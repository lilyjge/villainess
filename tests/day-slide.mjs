import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const checks = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { paper, stone } = await import('/src/content/reach.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function run(covered, load, stacked) {
        const trial = dayScene({ ...fixture, pacedSpeech: true })
        const s = trial.setup
        const at = { x: 13, y: 1.015, z: stacked ? -10.235 : -10.2 }
        const base = {
          ...paper,
          label: 'board',
          id: 'base',
          width: 0.29,
          depth: 0.178,
          height: 0.032,
          kg: 0.6,
          bearingKg: 1,
          color: 0x704323,
          location: { at },
        }
        const top = { ...at, y: at.y + base.height }
        s.items = stacked
          ? [base, { ...load, location: { at: top } }]
          : [{ ...load, location: { at } }]
        Object.assign(s.people[0], { x: 12.877, z: -9.76, gaze: { pitch: 0.82, yaw: -0.26 } })
        if (covered)
          s.panels.push({ x: 13, z: -10.11, y: 0, width: 2, depth: 0.016, height: 2.3, loss: 5 })
        const view = openShared(eyes, trial, {
          turns: [4, 1],
          decisionTicks: 180,
          intervalTicks: 40,
          openingOnly: true,
          coordinated: true,
          approach: true,
          slide: true,
        })
        const answer = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 0.5 })
        const [first, other] = view.advance(0).arrivals
        const requests = [first]
        eyes.stage.eyes(eyes.camera, view.snapshot().people[0])
        const target = eyes.camera.position
          .clone()
          .set(
            at.x + (stacked ? 0.115 : 0),
            at.y + (stacked ? base.height : load.height),
            at.z + (stacked ? 0.064 : 0),
          )
          .project(eyes.camera)
        const uv = covered ? [0.5, 0.5] : [0.5 + target.x / 2, 0.5 - target.y / 2]
        const frame = first.packet.targets[0].frame
        view.finishTurn(other, answer(null, { volume: 'call', text: 'This side.' }))
        view.finishTurn(
          first,
          answer({ action: 'slide', shift: [0.16, 0], hand: 'right', uv, frame }),
        )
        for (;;) {
          const a = view.advance(400)
          for (const event of a.arrivals) {
            requests.push(event)
            view.finishTurn(event, answer(null))
          }
          if (a.done) break
        }
        const { archive } = view.finish()
        const grip = []
        for (const { state } of archive.moments) {
          const body = state.people[0]
          const at = body.active?.contactAt
          if (!at || state.tick > 113) continue
          eyes.stage.pose(state)
          const hand = eyes.stage.rigs.get(body.id).world('Grip_R', v())
          grip.push(Math.round(1000 * hand.distanceTo(v(at.x, at.y, at.z))))
        }
        return {
          grip,
          requests,
          shifts: archive.effects.filter((e) => e.kind === 'shift').length,
          fail: archive.effects.filter((e) => e.kind === 'fail').map((e) => e.why),
          after: view.snapshot().items.map((i) => i.location.at),
        }
      }
      const checks = []
      for (const covered of [false, true])
        for (const stacked of [false, true]) {
          const a = run(covered, stone, stacked),
            b = run(covered, paper, stacked)
          checks.push({
            covered,
            stacked,
            same: JSON.stringify(a.requests) === JSON.stringify(b.requests),
            shifts: [a.shifts, b.shifts],
            x: [...a.after, ...b.after].map((p) => p.x),
            grip: [a.grip, b.grip],
            fail: [a.fail, b.fail],
            ticks: a.requests.map((e) => e.packet.tick),
            available: a.requests.every((e) => e.packet.actions.includes('slide')),
            words: a.requests.flatMap((e) =>
              e.packet.sensations.filter((c) => c.words).map((c) => c.words),
            ),
          })
        }
      return checks
    },
    { setting, residents },
  )
  for (const check of checks) {
    console.log(check)
    assert.equal(check.same, check.covered)
    assert.ok(check.available)
    for (const errors of check.grip) {
      assert.equal(errors.length, check.covered ? 0 : 4)
      assert.ok(errors.every((mm) => mm <= 2))
    }
    assert.deepEqual(check.ticks, [0, 40, 80, 120])
    assert.deepEqual(check.words, ['This side.'])
    const count = check.stacked ? 2 : 1
    assert.deepEqual(check.shifts, check.covered ? [0, 0] : [40 * count, 40 * count])
    assert.deepEqual(check.x, Array(2 * count).fill(check.covered ? 13 : 12.84))
  }
})
