// The follower can use only observed motion and the visible corridor.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
await visualWorker(async (page) => {
  const results = await page.evaluate(async () => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const cast = [
      {
        role: 'First',
        identity: 'At work.',
        goal: 'Visit the end.',
        joinWalks: true,
        knownPlaces: ['End'],
      },
      { role: 'Second', identity: 'At work.', goal: 'Go ahead.' },
    ]
    function run(side, narrow, guided = false, seed = 109) {
      const setting = {
        title: 'Passage',
        room: {
          responsive: true,
          floor: { left: -5, right: 5, far: -9, near: 14 },
          cases: [],
          items: [],
          tables: [],
          panels: narrow
            ? [-1, 1].map((sign) => ({
                x: sign * 2.835,
                z: 2.46,
                y: 0,
                width: 4.32,
                height: 2.36,
                depth: 1.63,
                loss: 38,
              }))
            : [],
        },
        stations: [
          { id: 'a', x: side * 0.43, z: -5, yaw: 0, gaze: { yaw: 0, pitch: 0.04 } },
          { id: 'b', x: 0, z: -3.35, yaw: 0 },
        ],
        places: { End: { x: 0, z: 12, yaw: 0 } },
      }
      const run = new Rounds(cast, seed, setting),
        w = run.world,
        s = w.state,
        [p, q] = s.people
      if (!guided) run.observe(eyes)
      else eyes.arrange(s)
      const guide = new Practice(run)
      guide.guide(guided ? 0 : 1)
      w.enqueue(q.id, { action: 'walk', to: { x: 0, z: 11.2 } }, { action: 'wait', ticks: 240 })
      guide.log.input()
      if (guided) {
        eyes.present(s, p, 2)
        const aim = v(q.x, 1.25, q.z).project(eyes.camera)
        if (
          !guide.point(eyes, [0.5 + 0.5 * aim.x, 0.5 - 0.5 * aim.y], {
            action: 'follow',
            gap: 'beside',
          })
        )
          throw Error('visible patch refused')
      }
      const summary = {
        side,
        narrow,
        guided,
        began: 0,
        last: 0,
        across: 0,
        before: 0,
        inside: 0,
        after: 0,
        closest: Infinity,
        shift: 0,
        failures: 0,
      }
      const trace = [],
        poses = []
      for (let t = 1; t <= 768; t++) {
        guide.step()
        poses.push(JSON.stringify(p))
        const m = p.active?.alignment
        const gap = Math.hypot(p.x - q.x, p.z - q.z)
        const lag = q.z - p.z
        if (m) {
          if (!summary.began) summary.began = t
          summary.last = t
          if (Math.abs(p.x) > 0.68 && Math.abs(lag) < 0.57) {
            summary.across++
            if (q.z < 1.2) summary.before++
            if (p.z > 3.5) summary.after++
          }
          if (Math.abs(p.z - 2.46) < 0.81 && Math.abs(p.x) < 0.31 && lag > 0.76) summary.inside++
          summary.shift = Math.max(summary.shift, side * p.x)
        }
        summary.closest = Math.min(summary.closest, gap)
        if (t % 20 === 0)
          trace.push(
            [t, p.x, p.z, p.yaw, p.gaze.yaw, lag, m?.yaw ?? 0, m?.pace ?? 0, m?.room ?? -1].map(
              (q) => Math.round(q * 100) / 100,
            ),
          )
      }
      summary.failures = w.events.filter((e) => e.kind === 'fail' && e.actor === p.id).length
      const replay = new Replay(guide.log.export(cast, setting))
      for (let t = 1; t <= poses.length; t++)
        if (JSON.stringify(replay.at(t).people[0]) !== poses[t - 1]) throw Error('Seek ' + t)
      return { summary, trace }
    }
    return [
      run(1, false),
      run(-1, false),
      run(1, true),
      run(-1, true),
      run(1, false, true),
      run(-1, true, true),
    ]
  })
  console.table(results.map((r) => r.summary))
  for (const { summary: m, trace } of results) {
    assert(m.closest >= 0.74 && m.shift > 0.77)
    assert.equal(m.failures, 0)
    assert(m.began <= 60 && m.last >= 720)
    if (m.narrow) {
      assert(m.inside > 75 && m.after >= 100, JSON.stringify(trace))
    } else {
      assert(m.across >= 400)
    }
  }
})
