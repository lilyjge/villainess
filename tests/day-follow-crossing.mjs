// Test deliberately ambiguous interruptions. A person in the same
// cloth crosses in front while the observer is waiting for a reply.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ setting, residents }) => {
      const { World } = await import('/src/world/world.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { Pursuit } = await import('/src/perception/pursuit.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const results = []
      for (const sign of [1, -1])
        for (const crossing of [false, true])
          for (const dye of [0x9bb2af, 0xc67153]) {
            const s = dayScene({
              setting,
              residents,
              eyeHead: true,
              balanced: true,
              planted: true,
            }).setup
            Object.assign(s, { items: [], tables: [], panels: [] })
            s.floor.far = -20
            Object.assign(s.people[0], {
              x: 13,
              z: -8.3,
              yaw: Math.PI,
              gaze: { yaw: 0, pitch: 0.12 },
            })
            Object.assign(s.people[1], { x: 13, z: -11.7, yaw: Math.PI, fabric: 0x9bb2af })
            s.people.push({
              ...s.people[1],
              id: 'third',
              voice: 'three',
              x: 13 - 1.2 * sign,
              z: crossing ? -9.85 : -16.5,
              yaw: (sign * Math.PI) / 2,
              fabric: dye,
            })
            const world = new World(s)
            const [p, q, r] = world.state.people
            eyes.arrange(world.state)
            world.enqueue(q.id, { action: 'walk', to: { x: q.x, z: q.z - 3.3 } })
            world.enqueue(
              r.id,
              { action: 'walk', to: { x: 13, z: r.z } },
              { action: 'wait', ticks: 26 },
              { action: 'walk', to: { x: r.x + 2.45 * sign, z: r.z } },
            )
            const tracker = new Pursuit()
            let uv,
              lost,
              worst = 0
            const delayed = new Pursuit()
            for (let tick = 0; tick <= 150; tick += 10) {
              world.advance(tick - world.state.tick)
              const sampler = new Pursuit()
              eyes.follow(world.state, p, sampler)
              const f = sampler.trace.at(-1)
              delayed.see(f, true)
              if (tick === 0) {
                const center = v(q.x, 1.25, q.z).project(eyes.camera)
                uv = [0.5 + center.x / 2, 0.5 - center.y / 2]
              }
              if (lost !== undefined) continue
              tracker.see(f, false)
              const aim = tick ? tracker.advance() : tracker.follow(0, uv, 0, true)
              if (!aim) lost = tick
              else worst = Math.max(worst, Math.hypot(aim.target.x - q.x, aim.target.z - q.z))
            }
            const late = !!delayed.follow(0, uv, 150, true)
            results.push({
              sign,
              crossing,
              same: r.fabric === q.fabric,
              lost,
              worst: +worst.toFixed(3),
              late,
            })
          }
      return results
    },
    { setting, residents },
  )
  console.table(rows)
  for (const row of rows) {
    assert.ok(row.worst < 0.45)
    assert.equal(row.late, !row.crossing)
    if (row.crossing) assert.ok(row.lost > 20 && row.lost < 110)
    else assert.equal(row.lost, undefined)
  }
})
