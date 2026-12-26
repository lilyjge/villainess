import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const cases = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function run(direction, screen) {
        const trial = dayScene({ ...fixture, passing: 'adaptive', pacedSpeech: true })
        const setup = trial.setup
        setup.tables = []
        setup.items = []
        Object.assign(setup.people[0], { x: 13, z: -8.5, gaze: { yaw: 0, pitch: 0.05 } })
        Object.assign(setup.people[1], { x: 13 + direction * 0.31, z: -10.85 })
        if (screen)
          setup.panels.push({
            x: 13,
            z: -10,
            y: 0,
            width: 4.1,
            depth: 0.1,
            height: 3.5,
            loss: 60,
          })
        const s = openShared(eyes, trial, {
          turns: [5, 1],
          decisionTicks: 136,
          intervalTicks: 30,
          openingOnly: true,
        })
        const requests = [],
          evidence = [],
          path = []
        for (;;) {
          const a = s.advance(1200)
          evidence.push(...a.samples[0])
          for (const event of a.arrivals) {
            if (event.seat === 0) {
              requests.push(event)
              const p = s.snapshot().people[0]
              path.push([p.x, p.z, p.yaw])
            }
            const action =
              event.seat === 0 && event.packet.tick === 0
                ? { action: 'walk', forward: 4.65, left: 0 }
                : null
            s.finishTurn(event, { action, speech: null, reconsiderAfterSeconds: 0.5 })
          }
          if (a.done) break
        }
        const { archive } = s.finish()
        const bumps = archive.effects.filter((e) => e.kind === 'touch' || e.kind === 'fail')
        return { requests, evidence, path, bumps, end: s.snapshot().tick }
      }
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
      return [false, true].map((screen) => {
        const a = run(-1, screen),
          b = run(1, screen)
        return {
          screen,
          ticks: a.requests.map((e) => e.packet.tick),
          sameRequests: same(a.requests, b.requests),
          sameEvidence: same(
            a.evidence.filter((e) => e.tick <= 120),
            b.evidence.filter((e) => e.tick <= 120),
          ),
          firstChange: a.evidence.find((e, i) => !same(e, b.evidence[i]))?.tick,
          sameMovement: same(a.path, b.path),
          end: [a.end, b.end],
          x: [a.path.at(-1)[0], b.path.at(-1)[0]],
          bumps: [...a.bumps, ...b.bumps],
        }
      })
    },
    { setting, residents },
  )
  console.log(JSON.stringify(cases))
  for (const c of cases) {
    assert.deepEqual(c.ticks, [0, 30, 60, 90, 120])
    assert.equal(c.sameRequests, c.screen)
    assert.equal(c.sameEvidence, c.screen)
    assert.equal(c.sameMovement, c.screen)
    assert.deepEqual(c.bumps, [])
    if (c.screen) {
      assert.equal(c.end[0], c.end[1])
      assert.ok(
        c.firstChange > 120 && c.firstChange < c.end[0],
        'A walker should see the other person after rounding the partition',
      )
    } else assert.ok(c.x[0] > 13.15 && c.x[1] < 12.85)
  }
})
