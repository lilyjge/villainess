// Selection accuracy at reply time. The metric alone has access to the
// moving body. Probe the same pictures with several independent trackers.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ setting, residents }) => {
      const { World } = await import('/src/world/world.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { Pursuit } = await import('/src/perception/pursuit.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const rows = []
      for (const [range, shade] of [
        [1.59, 0x8f97ff],
        [2.53, 0x30fb39],
        [3.34, 0xf884ac],
        [4.8, 0x95bbfa],
      ]) {
        for (const side of [0, 1, -1]) {
          const setup = dayScene({
            setting,
            residents,
            balanced: true,
            planted: true,
            eyeHead: true,
            interoception: true,
            pacedSpeech: true,
            passing: 'yield',
          }).setup
          Object.assign(setup, { tables: [], items: [], panels: [] })
          setup.floor.far = -21
          Object.assign(setup.people[0], {
            x: 13,
            z: -8.27,
            yaw: Math.PI,
            gaze: { yaw: 0, pitch: 0.13 },
          })
          Object.assign(setup.people[1], { x: 13, z: -8.27 - range, yaw: Math.PI, fabric: shade })
          const w = new World(setup),
            s = w.state,
            [p, q] = s.people
          eyes.arrange(s)
          eyes.projections.enableTracking([p.id])
          const sampler = eyes.projections.tracker(p.id)
          const probes = []
          for (let t = 0; t <= 180; t += 10) {
            if (t === 10) {
              w.advance(6)
              w.enqueue(q.id, { action: 'walk', to: { x: q.x - 2.35 * side, z: q.z - 4.65 } })
              w.say(q.id, { text: 'This way.', volume: 'normal' })
            }
            w.advance(t - s.tick)
            eyes.read(s, p, t)
            if (t === 0)
              for (const y of [0.69, 0.91, 1.07, 1.25, 1.39, 1.55]) {
                const uvw = v(q.x, y, q.z).project(eyes.camera)
                if (Math.abs(uvw.y) > 0.96) continue
                const uv = [0.5 + uvw.x * 0.5, 0.5 - uvw.y * 0.5]
                for (const walking of [false, true])
                  probes.push({ y, uv, walking, eye: new Pursuit(), error: 0 })
              }
            for (const probe of probes) {
              if (probe.lost !== undefined) continue
              probe.eye.see(sampler.trace.at(-1), true)
              const aim = t ? probe.eye.advance() : probe.eye.follow(0, probe.uv, t, probe.walking)
              if (!aim) probe.lost = t
              else
                probe.error = Math.max(
                  probe.error,
                  Math.hypot(aim.target.x - q.x, aim.target.z - q.z),
                )
            }
          }
          for (const { eye, uv, ...probe } of probes) rows.push({ ...probe, side, range })
        }
      }
      return rows
    },
    { setting, residents },
  )
  for (const walking of [false, true]) {
    const group = rows.filter((r) => r.walking === walking)
    const summary = {}
    for (const row of group) {
      const label = row.y
      const tally = (summary[label] ??= { tracked: 0, missed: 0, lost: 0, drift: 0, worst: 0 })
      tally[
        row.lost === 0 ? 'missed' : row.lost ? 'lost' : row.error > 0.47 ? 'drift' : 'tracked'
      ]++
      tally.worst = Math.max(+row.error.toFixed(2), tally.worst)
    }
    console.log(walking ? 'Walking' : 'Watching')
    console.table(summary)
    const tracked = group.filter((r) => r.lost === undefined && r.error < 0.47).length
    console.log(tracked, 'of', group.length)
    if (walking) assert.ok(tracked >= 65 && group.every((r) => r.error < 0.47))
  }
})
