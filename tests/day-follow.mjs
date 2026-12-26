// The test can measure both bodies. The walking controller receives only
// a pixel on the observer's leased view and unlabelled later exposures.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const result = await page.evaluate(
    async ({ setting, residents }) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { World } = await import('/src/world/world.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function one(sign, mode, delay = 0, gap = 1.12, uv = [0.5, 0.52]) {
        const trial = dayScene({
          setting,
          residents,
          pacedSpeech: true,
          socialGaze: 'motion',
          eyeHead: true,
          balanced: true,
          planted: true,
          passing: 'yield',
          interoception: true,
        })
        const s = trial.setup
        s.tables = []
        s.items = []
        s.panels = []
        s.floor.far = -21
        Object.assign(s.people[0], { x: 13, z: -8.3, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.12 } })
        const cross = mode === 'side' || mode === 'shelter'
        const tilt = cross ? Math.PI / 2 : mode === 'oblique' ? 0.56 : mode === 'hidden' ? 0.22 : 0
        Object.assign(s.people[1], {
          x: 13,
          z: -10.8,
          yaw: Math.PI - sign * tilt,
          fabric: sign > 0 ? 0x6ca372 : 0x537dd4,
        })
        if (mode === 'hidden')
          s.panels.push({ x: 13, z: -9.62, y: 0, width: 7.8, height: 3.3, depth: 0.08, loss: 65 })
        if (mode === 'shelter')
          s.panels.push({
            x: 13 + sign * 1.85,
            z: -10.2,
            y: 0,
            width: 2.9,
            height: 3.3,
            depth: 0.08,
            loss: 65,
          })
        const view = openShared(eyes, trial, {
          decisionTicks: 835,
          horizon: 80,
          intervalTicks: 130,
          coordinated: true,
          tracking: true,
          following: true,
          openingOnly: true,
          predictMotion: true,
          turns: [7, 1],
        })
        const [observer, walker] = view.advance(0).arrivals
        const [p, q] = view.snapshot().people
        const inputs = [observer],
          samples = [],
          paths = [],
          checks = []
        const choice = (action) => ({ action, speech: null, reconsiderAfterSeconds: 2 })
        if (!observer.packet.actions.includes('follow')) throw Error('Missing follow')
        view.finishTurn(
          walker,
          choice(
            mode === 'still' ? null : { action: 'walk', left: 0, forward: cross ? 2.68 : 4.97 },
          ),
        )
        if (delay) {
          const first = view.advance(delay)
          samples.push(...first.samples[0])
          if (first.tick !== delay) throw Error('incorrect delay')
        }
        const initial = view.finishTurn(
          observer,
          choice({ action: 'follow', gap, uv, frame: observer.packet.targets[0].frame }),
        ).result
        let closest = 100,
          lost,
          done,
          stopped,
          failed
        const range = () => Math.hypot(p.x - q.x, p.z - q.z)
        for (let i = delay + 1; i < 998; i++) {
          const step = view.advance(i)
          samples.push(...step.samples[0])
          if (i % 30 === 0 || step.done) {
            const round = (n) => Math.round(100 * n) / 100
            paths.push([
              i,
              round(p.x),
              round(p.z),
              round(range()),
              round(p.motion),
              eyes.projections.tracker(p.id)?.status,
            ])
          }
          closest = Math.min(closest, range())
          if (!lost && eyes.projections.tracker(p.id)?.status === 'lost') lost = i
          if (!done && eyes.projections.tracker(p.id)?.status === 'finished') done = i
          if (i > delay + 1 && !stopped && !p.active) stopped = i
          if (i % 20 === 0) {
            const copy = new World({ state: view.snapshot(), events: [] })
            checks.push([copy.state.tick, p.x, p.z, p.gaze.yaw])
          }
          for (const e of step.arrivals) {
            inputs.push(e)
            const cancel = mode === 'stop' && inputs.length === 3
            view.finishTurn(e, choice(cancel ? { action: 'stop', activity: e.activity } : null))
          }
          if (step.done) break
        }
        const summary = view.finish()
        failed = summary.archive.effects
          .filter((e) => e.kind === 'fail' || e.kind === 'gap')
          .map((e) => e.why)
        return {
          trace: mode === 'hidden' ? JSON.stringify([inputs, samples, checks]) : null,
          mode,
          sign,
          delay,
          gap,
          closest: +closest.toFixed(3),
          final: +range().toFixed(3),
          end: [+p.x.toFixed(3), +p.z.toFixed(3)],
          initial: initial.motion,
          ticks: inputs.map((i) => i.packet.tick),
          failed,
          done,
          lost,
          stopped,
          paths,
        }
      }
      const rows = []
      for (const args of [
        ['straight'],
        ['oblique'],
        ['side'],
        ['straight', 180],
        ['still', 0, 1.8],
        ['stop'],
        ['hidden'],
        ['shelter'],
        ['shelter', 140],
      ]) {
        const { trace: a, ...left } = one(1, ...args),
          { trace: b, ...right } = one(-1, ...args)
        rows.push(left, right)
        if (left.mode === 'hidden' && a !== b) throw Error('hidden observer changed')
      }
      return rows
    },
    { setting, residents },
  )
  for (const { paths, ...row } of result) console.log(JSON.stringify(row))
  for (const row of result) {
    if (row.mode === 'hidden' || (row.mode === 'shelter' && row.delay)) {
      assert.equal(row.initial, 'rejected')
      assert.deepEqual(row.end, [13, -8.3])
      continue
    }
    assert.equal(row.initial, 'issued')
    assert.ok(row.closest >= 0.65)
    assert.deepEqual(row.failed, [])
    if (row.mode === 'shelter') {
      assert.ok(row.lost && row.lost < 100)
      assert.equal(row.stopped, row.lost + 1)
      assert.ok(row.end[1] < -8.5 && row.end[1] > -9.5)
    } else if (row.mode === 'stop') {
      assert.equal(row.stopped, row.ticks[2] + 1)
      assert.ok(row.final > 2.5)
    } else {
      assert.equal(row.lost, undefined)
      assert.equal(row.done, row.delay + 720)
      assert.ok(Math.abs(row.final - row.gap) < 0.25)
      if (row.mode === 'side' || row.mode === 'oblique')
        assert.ok((row.end[0] - 13) * row.sign > 1.25)
    }
  }
})
