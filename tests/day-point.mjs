import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })

await visualWorker(async (page) => {
  const checks = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const answer = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 0.5 })
      function run(covered, hand, x) {
        const trial = dayScene({ ...fixture, pacedSpeech: true })
        const s = trial.setup
        s.tables = []
        s.items = []
        s.panels = [{ x: 13, y: 0, z: -14.85, width: 8, depth: 0.12, height: 3.6, loss: 12 }]
        Object.assign(s.people[0], { x: 13, z: -9, gaze: { yaw: 0, pitch: 0.06 } })
        Object.assign(s.people[1], { x: 13, z: -11.4, gaze: { yaw: 0, pitch: 0.1 } })
        if (covered)
          s.panels.push({ x: 13, z: -10.12, y: 0, width: 7.8, depth: 0.14, height: 3.2, loss: 3 })
        const session = openShared(eyes, trial, {
          turns: [1, 4],
          intervalTicks: 30,
          decisionTicks: 130,
          coordinated: true,
          approach: true,
        })
        const [who, first] = session.advance(0).arrivals
        const requests = [first]
        const frame = who.packet.targets[0].frame
        session.finishTurn(
          who,
          answer(
            { action: 'point', hand, frame, pointAt: [x, 0.55] },
            { volume: 'normal', text: 'Here.' },
          ),
        )
        session.finishTurn(first, answer(null))
        let direction = null
        for (;;) {
          const step = session.advance(240)
          for (const event of step.arrivals) {
            requests.push(event)
            if (event.packet.tick === 60) {
              const person = session.snapshot().people[0]
              const rig = eyes.stage.rigs.get(person.id)
              const { indication: tip, command } = person.active
              const target = command.toward
              const side = hand === 'left' ? '_L' : '_R'
              const knuckle = rig.group.getObjectByName('Index' + side).getWorldPosition(v())
              const joint = rig.group.getObjectByName('IndexTip' + side).getWorldPosition(v())
              const axis = joint.clone().sub(knuckle)
              const finger = joint.clone().addScaledVector(axis, 0.92)
              const miss = finger.distanceTo(v(tip.x, tip.y, tip.z))
              const angle = axis.angleTo(v(target.x, target.y, target.z).sub(finger))
              direction = {
                degrees: (angle * 180) / Math.PI,
                mm: 1000 * miss,
                yaw: person.gaze.yaw,
              }
            }
            session.finishTurn(event, answer(null))
          }
          if (step.done) break
        }
        session.finish()
        return { requests, direction }
      }
      const pairs = []
      for (const hand of ['left', 'right'])
        for (const hidden of [false, true]) {
          const a = run(hidden, hand, 0.23)
          const b = run(hidden, hand, 0.77)
          const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
          const meta = (r) => JSON.stringify(r, (k, v) => (k === 'png' ? undefined : v))
          pairs.push({
            hand,
            hidden,
            directions: [a.direction, b.direction],
            sameOpening: same(a.requests[0], b.requests[0]),
            sameAll: same(a.requests, b.requests),
            sameMeta: meta(a.requests) === meta(b.requests),
            ticks: a.requests.map((e) => e.packet.tick),
            words: a.requests.flatMap((e) =>
              e.packet.sensations.filter((c) => c.words).map((e) => e.words),
            ),
            images: [a, b].map((c) => c.requests[2].packet.images.at(-1).png),
          })
        }
      return pairs
    },
    { setting, residents },
  )
  for (const { images, ...check } of checks) {
    console.log(JSON.stringify(check))
    for (const [i, png] of images.entries())
      await writeFile(
        dir + '/point-' + check.hand + '-' + (check.hidden ? 'screen' : 'open') + '-' + i + '.png',
        Buffer.from(png.split(',')[1], 'base64'),
      )
  }
  for (const c of checks) {
    assert.ok(c.sameOpening)
    assert.equal(c.sameAll, c.hidden)
    assert.deepEqual(c.ticks, [0, 30, 60, 90])
    assert.deepEqual(c.words, ['Here.'])
    for (const d of c.directions) assert.ok(d.degrees < 2 && d.mm < 3)
    assert.ok(c.directions[0].yaw > 0 && c.directions[1].yaw < 0)
  }
})
