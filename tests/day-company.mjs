// Same words in a different room. Vary what the neighbour does, then
// repeat behind a screen. Compare every input to the local controller.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import workers from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(async (workers) => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const trials = []
    async function run(go, covered, optIn = true) {
      const setting = {
        title: 'Shared walkway',
        room: {
          responsive: true,
          floor: { left: 9, right: 21, far: -14, near: 2 },
          tables: [],
          cases: [],
          items: [],
          panels: covered
            ? [{ x: 15, y: 0, z: -9.45, width: 11.8, depth: 0.12, height: 3.5, loss: 70 }]
            : [],
        },
        stations: [
          { id: 'a', x: 15, z: -12, yaw: 0, gaze: { yaw: 0, pitch: 0.03 }, voice: 'one' },
          { id: 'b', x: 15.38, z: -8.75, yaw: 0, voice: 'two' },
        ],
        places: { End: { x: 15, z: covered ? -10 : 1.2, yaw: 0 } },
      }
      const cast = [{ ...workers[0], joinWalks: optIn, knownPlaces: ['End'] }, workers[1]]
      const run = new Rounds(cast, 109, setting)
      const w = run.world,
        s = w.state,
        [p, q] = s.people
      const evidence = [],
        snapshots = [],
        raw = []
      run.observe({
        projections: eyes.projections,
        arrange: (s) => eyes.arrange(s),
        listen(state, p, sector) {
          const point = eyes.listen(state, p, sector)
          const view = eyes.projections.records.get(p.id).get(s.tick)
          const pair = eyes.projections.tracker(p.id)?.trace.at(-1)
          const hash = (data) =>
            crypto.subtle.digest('SHA-256', data).then((a) => Array.from(new Uint8Array(a)))
          raw.push(Promise.all([hash(eyes.pixels), hash(view.depth)]))
          evidence.push([s.tick, sector, point, view.inverse.elements, pair?.frame])
          return point
        },
      })
      const control = new Practice(run)
      control.guide(1)
      if (go !== 'still')
        w.enqueue(q.id, {
          action: 'walk',
          to: go === 'across' ? { x: 20.2, z: -8.75 } : { x: 15.38, z: -3 },
        })
      control.log.input()
      const { visits } = run.minds[0]
      const sounds = []
      const receive = run.minds[0].listen.bind(run.minds[0])
      run.minds[0].listen = (sound, visual) => {
        sounds.push(sound)
        receive(sound, visual)
      }
      const gaps = []
      for (let t = 0; t < 1000; t++) {
        if (t === 228) {
          if (!control.use({ action: 'speak', speech: { text: 'Morning.', volume: 'normal' } }))
            throw Error('failed to speak')
        }
        control.step()
        snapshots.push(JSON.stringify(p))
        if (p.paused?.reason === 'company') gaps.push([s.tick, Math.hypot(p.x - q.x, p.z - q.z)])
      }
      const replay = new Replay(JSON.parse(JSON.stringify(control.log.export(cast, setting))))
      for (let t = s.tick; t > 0; t--) {
        if (JSON.stringify(replay.at(t).people[0]) !== snapshots[t - 1]) throw Error('Seek ' + t)
      }
      const packet = JSON.stringify([
        cast[0],
        run.known(0),
        evidence,
        await Promise.all(raw),
        snapshots,
        sounds,
      ])
      return {
        go,
        covered,
        optIn,
        samples: evidence.length,
        joined: gaps.length,
        first: gaps[0]?.[0],
        end: gaps.at(-1)?.[0],
        gap: gaps.at(-1)?.[1],
        nearest: Math.min(...gaps.map((g) => g[1])),
        words: sounds.filter((c) => c.words).map((c) => c.words),
        arrived: visits.recent(s.tick).some((v) => v.place === 'End'),
        packet,
      }
    }
    for (const covered of [false, true]) {
      let reference
      for (const go of ['ahead', 'across', 'still']) {
        const { packet, ...summary } = await run(go, covered)
        if (reference === undefined) reference = packet
        else if (covered && packet !== reference)
          throw Error('Hidden movement affected decision evidence')
        trials.push(summary)
      }
    }
    const { packet, ...other } = await run('ahead', false, false)
    trials.push(other)
    return trials
  }, workers)
  console.table(rows)
  const [shared, ...rest] = rows
  assert.ok(shared.first < 100 && shared.joined > 100 && shared.nearest >= 0.65)
  assert.ok(rows.every((r) => r.arrived && r.samples > 1))
  assert.ok(rest.every((r) => !r.joined))
  for (const r of rows) assert.deepEqual(r.words, r.covered ? [] : ['Morning.'])
})
