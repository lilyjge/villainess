// Only an audible, matching call should change the walker's gaze.
// The shoulder must be independent of the hidden speaker's exact position.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import workers from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const results = await page.evaluate(async (workers) => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const run = (x, words, callWords, hidden) => {
      const setting = {
        title: 'Calling',
        room: {
          responsive: true,
          floor: { left: -4, right: 4, far: -4, near: 4 },
          tables: [],
          cases: [],
          items: [],
          panels: hidden
            ? [{ x: 0, y: 0, z: -1.7, width: 7.8, height: 3.3, depth: 0.08, loss: 65 }]
            : [],
        },
        stations: [
          { id: 'walker', voice: 'a', x: 0, z: -0.8, yaw: 0, gaze: { yaw: 0, pitch: 0.06 } },
          { id: 'caller', voice: 'b', x, z: -2.9, yaw: 0 },
        ],
        places: { End: { x: 0, z: 3.4, yaw: 0 } },
      }
      const cast = [{ ...workers[0], callWords, knownPlaces: ['End'] }, workers[1]]
      const rounds = new Rounds(cast, 109, setting)
      rounds.observe(eyes)
      const w = rounds.world,
        p = w.state.people[0]
      w.enqueue(p.id, { action: 'walk', to: setting.places.End })
      const practice = new Practice(rounds)
      practice.guide(1)
      const poses = []
      for (let t = 0; t <= 192; t++) {
        if (t === 7 && !practice.use({ action: 'speak', speech: { text: words, volume: 'call' } }))
          throw Error('failed to call')
        poses.push(structuredClone(p))
        if (t < 192) practice.step()
      }
      const replay = new Replay(JSON.parse(JSON.stringify(practice.log.export(cast, setting))))
      for (let t = 192; t >= 0; t--) {
        if (JSON.stringify(replay.at(t).people[0]) !== JSON.stringify(poses[t]))
          throw Error('seek ' + t)
      }
      const first = poses.findIndex((p) => p.glance?.called)
      return {
        first,
        started: poses.findIndex((p) => Math.abs(p.gaze.yaw) > 0.03),
        peak: poses.reduce((m, p) => (Math.abs(p.gaze.yaw) > Math.abs(m) ? p.gaze.yaw : m), 0),
        position: poses.map((p) => [p.x, p.z, p.yaw]),
        trace: JSON.stringify(poses),
      }
    }
    const results = []
    for (const [name, other] of [
      ['掌事姑姑', '掌事宫女'],
      ['Senior clerk', 'Senior worker'],
    ]) {
      const a = run(-0.49, name + '!', [name], false)
      const b = run(0.49, name + '!', [name], false)
      const c = run(-0.49, name + '!', [], false)
      const d = run(-0.49, other + '!', [name], false)
      const e = run(-0.49, name + '!', [name], true)
      const f = run(0.49, other + '!', [name], true)
      const peak = [a, b, c, d, e, f].map((p) => p.peak)
      results.push({
        name,
        first: a.first,
        started: a.started,
        peak,
        behind: a.trace === b.trace,
        hidden: e.trace === f.trace,
        route: JSON.stringify(a.position) === JSON.stringify(c.position),
        travel: a.position.at(-1)[1] - a.position[0][1],
      })
    }
    return results
  }, workers)
  for (const row of results) {
    console.log(row)
    assert.ok(row.first > 30 && row.started - row.first >= 8 && row.started - row.first <= 18)
    assert.ok(row.behind && row.hidden && row.route && row.travel > 2)
    assert.deepEqual(row.peak.map(Math.abs), [1.12, 1.12, 0, 0, 0, 0])
  }
})
