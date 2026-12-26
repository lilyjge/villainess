// Test the same visual contingency with live local routines and the
// offscreen decision scheduler. All requests are supplied locally.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const results = await page.evaluate(async (residents) => {
    residents[0].knownPlaces = ['End']
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { dayScene } = await import('/src/day/room.ts')
    const { openShared } = await import('/src/agent/shared.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    function make(sign, hidden) {
      return {
        title: 'Passing',
        room: {
          responsive: true,
          floor: { left: -4, right: 4, far: -4, near: 4 },
          tables: [],
          items: [],
          cases: [],
          panels: hidden
            ? [{ x: 0, z: 2, y: 0, width: 7.5, depth: 0.09, height: 3, loss: 35 }]
            : [],
        },
        stations: [
          { id: 'a', x: 0, z: -1.1, yaw: 0, gaze: { yaw: 0, pitch: 0.045 } },
          { id: 'b', x: 1.02 * sign, z: 2.8, yaw: Math.PI },
        ],
        places: { End: { x: 0, z: 1.3, yaw: 0 } },
      }
    }
    function live(sign, hidden, mode) {
      const setting = make(sign, hidden)
      if (mode === 'seated')
        setting.room.tables.push({
          x: sign * 1.02,
          y: 0,
          z: 3.416,
          width: 0.85,
          height: 0.45,
          depth: 0.48,
        })
      const r = new Rounds(residents, 109, setting)
      r.observe(eyes)
      const w = r.world,
        s = w.state,
        p = s.people[0]
      if (mode === 'seated') {
        w.enqueue('b', { action: 'sit', at: { x: sign * 1.02, y: 0.45, z: 3.416 } })
        w.advance(160)
        if (!s.people[1].support) throw Error('missing seated passer')
      }
      const from = s.tick
      w.enqueue(p.id, { action: 'walk', to: setting.places.End })
      const control = new Practice(r)
      control.guide(1)
      if (mode === 'moving') control.use({ action: 'step', left: 0, forward: 0.98 })
      const poses = []
      if (mode === 'deliberate') {
        w.fixate(p.id, { yaw: 0, pitch: 0.02 }, 190)
        control.log.input()
      }
      for (let t = 0; t <= 143; t++) {
        if (t === 53 && mode === 'interrupt') {
          w.fixate(p.id, { yaw: 0, pitch: 0.12 }, 55)
          control.log.input()
        }
        poses.push(structuredClone(p))
        if (t < 143) control.step()
      }
      const tape = control.log.export(residents, setting),
        replay = new Replay(JSON.parse(JSON.stringify(tape)))
      for (let t = poses.length - 1; t >= 0; t--) {
        if (JSON.stringify(replay.at(from + t).people[0]) !== JSON.stringify(poses[t]))
          throw Error('passing seek ' + t)
      }
      const yaw = poses.map((p) => p.gaze.yaw)
      const start = poses.findIndex((p) => p.glance?.passing !== undefined)
      return {
        trace: JSON.stringify(poses),
        start,
        distance: start < 0 ? undefined : poses[start].z - poses[0].z,
        last: poses.findLastIndex((p) => p.glance?.passing !== undefined),
        peak: yaw.reduce((m, y) => (Math.abs(y) > Math.abs(m) ? y : m), 0),
        end: poses.at(-1).gaze.yaw,
      }
    }
    function recorded(sign, hidden, mode) {
      const trial = dayScene({
        residents,
        setting: make(sign, hidden),
        socialGaze: 'motion',
        balanced: true,
        planted: true,
        contactRoutes: true,
      })
      const view = openShared(eyes, trial, {
        decisionTicks: 140,
        intervalTicks: 60,
        horizon: 180,
        turns: [3, 1],
        openingOnly: true,
        coordinated: true,
        tracking: true,
        glimpses: true,
        appearanceMemory: true,
        passingLooks: mode !== 'old',
        predictMotion: mode === 'predicted',
      })
      const requests = [],
        samples = [],
        poses = [],
        gaze = []
      for (let until = 0; until < 340; until += 5) {
        const pulse = view.advance(until),
          p = view.snapshot().people[0]
        if (p.glance?.passing !== undefined) gaze.push(pulse.tick)
        samples.push(...pulse.samples[0])
        poses.push(structuredClone(p))
        for (const event of pulse.arrivals) {
          if (event.seat === 0) requests.push(event)
          const action =
            event.seat === 0 && pulse.tick === 0 ? { action: 'walk', left: 0, forward: 2.4 } : null
          view.finishTurn(event, {
            action,
            speech: null,
            reconsiderAfterSeconds: mode === 'predicted' ? null : 1,
          })
        }
        if (pulse.done) break
      }
      view.finish()
      return {
        trace: JSON.stringify([requests, samples, poses]),
        ticks: requests.map((e) => e.packet.tick),
        start: gaze.at(0) ?? -1,
        last: gaze.at(-1) ?? -1,
        peak: poses.reduce((m, p) => (Math.abs(p.gaze.yaw) > Math.abs(m) ? p.gaze.yaw : m), 0),
        end: poses.at(-1).gaze.yaw,
      }
    }
    const output = []
    for (const [run, mode, hidden = false] of [
      [live, 'walk'],
      [live, 'moving'],
      [live, 'seated'],
      [live, 'deliberate'],
      [live, 'interrupt'],
      [live, 'walk', true],
      [recorded, 'walk'],
      [recorded, 'old'],
      [recorded, 'walk', true],
      [recorded, 'predicted'],
      [recorded, 'predicted', true],
    ]) {
      const { trace: a, ...left } = run(1, hidden, mode)
      const { trace: b, ...right } = run(-1, hidden, mode)
      output.push({ run: run.name, mode, hidden, same: a === b, left, right })
    }
    return output
  }, residents)
  for (const r of results) console.log(JSON.stringify(r))
  for (const { hidden, mode, same, left, right } of results) {
    if (hidden) assert.equal(same, true)
    if (left.ticks)
      for (const pair of [left, right])
        assert.deepEqual(pair.ticks, mode === 'predicted' ? (hidden ? [0] : [0, 60]) : [0, 60, 120])
    for (const [sign, person] of [
      [1, left],
      [-1, right],
    ]) {
      if (hidden || mode === 'deliberate' || mode === 'old') {
        assert.equal(person.start, -1)
        assert.equal(person.peak, 0)
      } else {
        assert.ok(!same && person.peak * sign > 0.18)
        // A walk now starts from rest. The lower silhouette comes into
        // range one visual sample later, still within the first metre.
        assert.ok(
          person.start >= 10 && person.start <= (mode === 'seated' ? 75 : 55) && person.last < 115,
        )
        if (person.distance !== undefined) assert.ok(person.distance > 0 && person.distance < 1)
        if (mode === 'interrupt') assert.equal(person.last, 52)
        assert.ok(Math.abs(person.end) < 0.01)
      }
    }
  }
})
