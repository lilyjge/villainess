import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

// Same block, same appearance, same words. Only the carrier should know
// which arm is tiring. Behind a screen, even posture and breathing disappear.
await visualWorker(async (page) => {
  const checks = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function run(kg, screen, held) {
        const trial = dayScene({ ...fixture, interoception: true, pacedSpeech: true })
        const room = trial.setup
        const item = room.items[0]
        item.kg = kg
        if (held) item.location = { owner: room.people[1].id, hand: 'right' }
        Object.assign(room.people[0], { x: 13, z: -9.2, gaze: { yaw: 0, pitch: 0.12 } })
        Object.assign(room.people[1], { x: 13, z: -11.7 })
        if (screen)
          room.panels.push({
            x: 13,
            y: 0,
            z: -10.9,
            width: 3.7,
            height: 2.75,
            depth: 0.06,
            loss: 54,
          })
        const session = openShared(eyes, trial, {
          turns: [7, 7],
          intervalTicks: 270,
          decisionTicks: 1661,
          openingOnly: true,
          approach: true,
        })
        const people = [0, 1].map(() => ({ requests: [], evidence: [] }))
        for (;;) {
          const pulse = session.advance(1700)
          for (let i = 0; i < 2; i++) people[i].evidence.push(...pulse.samples[i])
          for (const a of pulse.arrivals) {
            people[a.seat].requests.push(a)
            session.finishTurn(a, { action: null, speech: null, reconsiderAfterSeconds: 1 })
          }
          if (pulse.done) break
        }
        session.finish()
        return people
      }
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
      const compare = (screen, held) => {
        const first = run(1.6, screen, held),
          second = run(2.95, screen, held)
        return {
          screen,
          held,
          unchanged: first.map((a, i) => same(a, second[i])),
          requests: first.map((a, i) => same(a.requests, second[i].requests)),
          sameOpen: first.map((a, i) => same(a.requests[0], second[i].requests[0])),
          ticks: second[0].requests.map((a) => a.packet.tick),
          observer: second[0].evidence.filter((e) => e.sense === 'body' && e.exertion),
          endings: [first, second].map((pair) => pair[1].requests.at(-1).packet.self),
          triggers: second[1].requests.filter((a) => a.packet.triggers.includes('effort')).length,
        }
      }
      return [compare(false, false), compare(false, true), compare(true, true)]
    },
    { setting, residents },
  )
  for (const c of checks) {
    console.log(JSON.stringify(c))
    assert.deepEqual(c.ticks, [0, 270, 540, 810, 1080, 1350, 1620])
    assert.deepEqual(c.observer, [])
    assert.deepEqual(c.sameOpen, [true, true])
    assert.deepEqual(c.unchanged, [c.screen || !c.held, !c.held])
    assert.deepEqual(c.requests, c.unchanged)
    if (c.held) {
      for (const e of c.endings) assert.equal(e.hands.right, 'heavy load')
      assert.deepEqual(c.endings[1].exertion, ['right arm tiring'])
      assert.ok(!c.endings[0].exertion?.includes('right arm tiring'))
      assert.equal(c.triggers, 1)
    } else assert.equal(c.triggers, 0)
  }
})
