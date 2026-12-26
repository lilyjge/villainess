import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const results = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const run = (loss, text, turns = 3) => {
        const trial = dayScene({ ...fixture, pacedSpeech: true })
        trial.setup.people[1].x = 13
        trial.setup.panels.push({
          x: 13,
          z: -11.45,
          y: 0,
          width: 5,
          depth: 0.07,
          height: 2.6,
          loss,
        })
        const s = openShared(eyes, trial, {
          turns: [turns, 1],
          decisionTicks: 100,
          intervalTicks: 30,
          approach: true,
          coordinated: true,
          openingOnly: true,
        })
        const requests = [],
          evidence = []
        for (;;) {
          const a = s.advance(300)
          evidence.push(...a.samples[0])
          for (const event of a.arrivals) {
            if (event.seat === 0) requests.push(event)
            s.finishTurn(event, {
              action: null,
              speech: event.seat === 1 ? { text, volume: 'normal' } : null,
              reconsiderAfterSeconds: 0.5,
            })
          }
          if (a.done) break
        }
        s.finish()
        return { requests, evidence, end: s.snapshot().tick }
      }
      const checks = []
      for (const loss of [4, 60]) {
        const a = run(loss, 'Wait. East!'),
          b = run(loss, 'Wait. Left!')
        const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
        checks.push({
          loss,
          ticks: a.requests.map((e) => e.packet.tick),
          match: a.requests.map((e, i) => same(e, b.requests[i])),
          heard: a.requests.map((e) =>
            e.packet.sensations.filter((s) => s.words).map((s) => s.words),
          ),
          sameHistory: same(a.evidence, b.evidence),
        })
      }
      const windDown = run(4, 'We can wait', 1)
      return { checks, end: windDown.end }
    },
    { setting, residents },
  )
  console.log(JSON.stringify(results))
  for (const r of results.checks) {
    const blocked = r.loss === 60
    assert.deepEqual(r.ticks, [0, 30, 60])
    assert.deepEqual(r.match, [true, true, blocked])
    assert.equal(r.sameHistory, blocked)
    assert.deepEqual(r.heard, blocked ? [[], [], []] : [[], ['Wait.'], ['East!']])
  }
  assert.ok(results.end > 70)
})
