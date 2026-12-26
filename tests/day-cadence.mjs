// Parallel walks in three corridors. Change only sound transmission
// to isolate response to an unseen rhythm. No subscription or speech.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(async (residents) => {
    const { openShared } = await import('/src/agent/shared.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { dayScene } = await import('/src/day/room.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const cast = residents.map((p) => ({ ...p, knownPlaces: [] }))
    function passage(side, mode) {
      return {
        title: 'Sound and direction',
        room: {
          responsive: true,
          floor: { left: -4, right: 4, far: -6, near: 10 },
          tables: [],
          items: [],
          cases: [],
          panels:
            mode === 'open'
              ? []
              : [-1, 1].map((k) => ({
                  x: k * 0.71,
                  z: 2,
                  y: 0,
                  width: 0.08,
                  height: 3,
                  depth: 14.8,
                  loss: mode === 'sealed' ? 45 : 3,
                })),
        },
        stations: [
          { id: 'listener', x: 0, z: -2, yaw: 0, gaze: { yaw: 0, pitch: 0.04 } },
          { id: 'neighbour', x: side * 1.42, z: -2, yaw: 0 },
        ],
        places: { End: { x: 0, z: 6, yaw: 0 } },
      }
    }
    function inspect(poses, evidence) {
      const list = poses.filter((p) => p.glance?.rhythm)
      return {
        start: list[0]?.glance.start ?? -1,
        turned: list.length,
        peak: poses.reduce((a, p) => (Math.abs(a) > Math.abs(p.gaze.yaw) ? a : p.gaze.yaw), 0),
        end: poses.at(-1).gaze.yaw,
        travel: poses.at(-1).z + 2,
        trace: JSON.stringify([poses, evidence]),
      }
    }
    function local(side, mode) {
      const setting = passage(side, mode)
      const run = new Rounds(cast, 109, setting)
      const w = run.world,
        s = w.state,
        [p, q] = s.people
      run.observe(eyes)
      w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 5 } })
      const control = new Practice(run)
      control.guide(1)
      if (mode !== 'still') w.enqueue(q.id, { action: 'walk', to: { x: q.x, z: 5 } })
      control.log.input()
      const poses = [],
        heard = []
      const mind = run.minds[0],
        listen = mind.listen.bind(mind)
      mind.listen = (sound, visual) => {
        heard.push(sound)
        listen(sound, visual)
      }
      for (let t = 0; t < 308; t++) {
        control.step()
        poses.push(structuredClone(p))
      }
      const replay = new Replay(JSON.parse(JSON.stringify(control.log.export(cast, setting))))
      for (let t = poses.length; t > 0; t--)
        if (JSON.stringify(replay.at(t).people[0]) !== JSON.stringify(poses[t - 1]))
          throw Error('missed glance at ' + t)
      return { ...inspect(poses, heard), steps: heard.filter((e) => e.sound === 'step').length }
    }
    function scheduled(side, mode) {
      const trial = dayScene({
        residents: cast,
        setting: passage(side, mode),
        socialGaze: 'motion',
        balanced: true,
        planted: true,
        momentum: true,
      })
      const view = openShared(eyes, trial, {
        decisionTicks: 435,
        intervalTicks: 70,
        horizon: 140,
        turns: [7, 1],
        coordinated: true,
        openingOnly: true,
        tracking: true,
        predictMotion: true,
        footsteps: true,
        passingLooks: true,
      })
      const poses = [],
        requests = [],
        samples = []
      for (let t = 0; t < 600; t += 4) {
        const pulse = view.advance(t)
        const p = view.snapshot().people[0]
        poses.push(structuredClone(p))
        samples.push(...pulse.samples[0])
        for (const event of pulse.arrivals) {
          if (!event.seat) requests.push(event)
          const go = pulse.tick === 0 && (!event.seat || mode !== 'still')
          view.finishTurn(event, {
            action: go ? { action: 'walk', left: 0, forward: 6.1 } : null,
            speech: null,
            reconsiderAfterSeconds: 1.25,
          })
        }
        if (pulse.done) break
      }
      view.finish()
      return {
        ...inspect(poses, [requests, samples]),
        openings: requests.length,
        views: samples.length,
      }
    }
    const data = []
    for (const run of [local, scheduled])
      for (const mode of ['open', 'thin', 'sealed', 'still']) {
        const { trace: a, ...left } = run(1, mode)
        const { trace: b, ...right } = run(-1, mode)
        data.push({ run: run.name, mode, same: a === b, left, right })
      }
    return data
  }, residents)
  for (const r of rows) console.log(JSON.stringify(r))
  for (const { same, mode, left, right } of rows) {
    const hears = mode === 'open' || mode === 'thin'
    assert.equal(same, !hears)
    for (const [side, q] of [
      [1, left],
      [-1, right],
    ]) {
      assert.ok(q.travel > 4.6)
      if (q.steps !== undefined) assert.equal(q.steps >= 5, hears)
      if (hears) {
        assert.ok(q.start > 105 && q.start < 220)
        assert.ok(q.peak * side > 1.45 && q.turned > 5)
      } else assert.equal(q.start, -1)
      assert.ok(Math.abs(q.end) < 0.05)
    }
  }
})
