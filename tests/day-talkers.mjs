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
      fixture.residents.push({ ...fixture.residents[1], role: 'Other' })
      fixture.setting.stations.push({
        ...fixture.setting.stations[1],
        x: 12,
        id: 'c',
        voice: 'third',
      })
      function run(active, metres, degrees, text, hidden, mode, swap = false) {
        const trial = dayScene({
          ...fixture,
          socialGaze: mode,
          pacedSpeech: true,
          competingSpeech: true,
        })
        const s = trial.setup
        s.items = []
        s.tables = []
        s.panels = []
        const [p, ...pair] = s.people
        Object.assign(p, { x: 13, z: -8.35, yaw: Math.PI, gaze: { yaw: 0, pitch: 0 } })
        for (const sign of [-1, 1]) {
          const theta = (sign * degrees * Math.PI) / 180
          Object.assign(pair[sign > 0 ? 0 : 1], {
            x: 13 - metres * Math.sin(theta),
            z: -8.35 - metres * Math.cos(theta),
            yaw: theta,
            fabric: (sign === 1) !== swap ? 0x93ccee : 0xeebe93,
          })
        }
        if (hidden)
          s.panels.push({ x: 13, z: -9.1, y: 0, width: 7.9, depth: 0.07, height: 2.64, loss: 1 })
        // Use the same observation window even when one of the two
        // bystanders finishes an unrelated movement a few ticks earlier.
        const session = openShared(eyes, trial, {
          turns: [3, 1, 1],
          intervalTicks: 60,
          decisionTicks: 150,
          horizon: 220,
          openingOnly: true,
          coordinated: true,
          glimpses: true,
          tracking: true,
        })
        const samples = [],
          requests = []
        let started, aim, alignment, staticAim
        for (let until = 0; until < 340; until += 10) {
          const pulse = session.advance(until)
          const [self] = session.snapshot().people
          samples.push(...pulse.samples[0])
          if (self.glance?.patch && !started) {
            started = pulse.tick
            aim = Math.sign(13 - self.glance.patch.x)
            const { heading, side } = self.glance.sector
            const frame = samples.findLast((s) => s.sense === 'sight').frame
            const fixed = eyes.projections.orient(self.id, frame, pulse.tick, { heading, side })
            staticAim = fixed && Math.sign(13 - fixed.x)
          }
          if (pulse.tick === 80) alignment = Math.round((self.gaze.yaw * 180) / Math.PI)
          for (const event of pulse.arrivals) {
            if (!event.seat) requests.push(event)
            session.finishTurn(event, {
              action: null,
              speech: event.seat === (active === 1 ? 1 : 2) ? { text, volume: 'normal' } : null,
              reconsiderAfterSeconds: 1,
            })
          }
          if (pulse.done) break
        }
        session.finish()
        return { requests, samples, aim, alignment, started, staticAim }
      }
      const trials = []
      for (const [d, theta, text, hidden = false, mode = 'motion', swap = false] of [
        [1.4, 22, 'Good morning!'],
        [2, 20, 'Good morning!'],
        [2.6, 20, 'Good morning!'],
        [3.7, 20, 'Good morning!'],
        [4.8, 20, 'Good morning!'],
        [1.5, 22, '你好呀。'],
        [2.6, 26, '你好呀。'],
        [3.7, 14, '你好呀。'],
        [4.8, 31, '你好呀。'],
        [1.5, 22, 'Hi.'],
        [2.6, 26, 'Hi.'],
        [3.7, 14, 'Hi.'],
        [4.8, 31, 'Hi.'],
        [1.4, 22, 'Good morning!', false, true],
        [2.6, 26, '你好呀。', false, true],
        [2.6, 26, '你好呀。', false, 'motion', true],
        [1.4, 22, 'Good morning!', true],
        [2.6, 26, '你好呀。', true],
      ]) {
        const a = run(1, d, theta, text, hidden, mode, swap)
        const b = run(-1, d, theta, text, hidden, mode, swap)
        const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
        trials.push({
          d,
          theta,
          text,
          hidden,
          mode,
          swap,
          aiming: [a.aim, b.aim],
          angles: [a.alignment, b.alignment],
          ticks: [a.started, b.started],
          original: [a.staticAim, b.staticAim],
          sameInputs: same(a.samples, b.samples),
          sameRequests: same(a.requests, b.requests),
          words: [a, b].map((r) =>
            r.samples
              .filter((e) => e.words)
              .map((e) => e.words)
              .join(''),
          ),
          openings: [a, b].map((r) => r.requests.map((q) => q.packet.tick)),
        })
      }
      return trials
    },
    { setting, residents },
  )
  const pairs = results.filter((r) => !r.hidden && r.mode === 'motion')
  const hits = (key) =>
    pairs.flatMap((r) => r[key].map((v, i) => v === (i === 0 ? 1 : -1))).filter(Boolean).length
  console.log(
    pairs.length * 2,
    'speaker swaps, shape only',
    hits('original'),
    'with facial motion',
    hits('aiming'),
  )
  assert.ok(hits('aiming') > hits('original'))
  for (const r of results) {
    assert.equal(r.sameInputs, r.hidden)
    assert.equal(r.sameRequests, r.hidden)
    assert.deepEqual(r.openings[0], r.openings[1])
    assert.ok(r.words[0] && r.words[0] === r.words[1])
    if (r.hidden) assert.deepEqual(r.angles, [0, 0])
    else if (r.mode === 'motion') {
      assert.deepEqual(r.aiming, [1, -1])
      assert.ok(Math.abs(r.angles[0] - r.theta) < 3 && Math.abs(r.angles[1] + r.theta) < 3)
    }
  }
})
