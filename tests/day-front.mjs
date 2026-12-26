// Change only an actor's orientation with light, range
// and positions varying between blocks. Each judgement needs two pictures.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import { places } from './fixtures/sightlines.mjs'

await visualWorker(async (page) => {
  const rows = await page.evaluate(async (places) => {
    const { World } = await import('/src/world/world.ts')
    const { dayScene, cast } = await import('/src/day/room.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Facing } = await import('/src/perception/front.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const rows = []
    for (const [i, [, x, z, u, v]] of places.entries()) {
      const { setup } = dayScene({
        residents: cast.slice(0, 2),
        northHall: true,
        bench: true,
        screens: true,
        socialGaze: 'motion',
        balanced: true,
        eyeHead: true,
        planted: true,
        responsive: true,
      })
      const yaw = Math.atan2(x - u, z - v)
      const w = new World(setup),
        s = w.state,
        [a, b] = s.people
      Object.assign(a, { x, z, gaze: { yaw: 0, pitch: 0.073 } })
      b.gaze = { yaw: 0, pitch: 0.053 }
      eyes.arrange(s)
      eyes.projections.enableSpeechMotion([b.id])
      for (const scale of [0.63, 0.87, 1]) {
        b.x = x + (u - x) * scale
        b.z = z + (v - z) * scale
        b.yaw = yaw + (i % 2 ? 0.172 : -0.225)
        for (const offset of [0, 7, -7, 14, -14, 24, -24, 36, -36, 56, -56, 90, -90, 155, 180]) {
          a.yaw = yaw + Math.PI + (offset * Math.PI) / 180
          const facing = new Facing()
          const heading = b.yaw + b.gaze.yaw
          const views = []
          for (const step of [17, 10]) {
            w.advance(step)
            const t = s.tick
            eyes.listen(s, b, { heading, side: 0, headroom: true })
            const sample = eyes.projections.facing(b.id, t, t, heading)
            facing.observe(t, sample)
            views.push(!!sample)
            if (
              eyes.projections.facing(a.id, t, t, heading) ||
              eyes.projections.facing(b.id, t, t + 1, heading)
            )
              throw Error('Wrong exposure')
          }
          const cue = facing.takeCue(s.tick)
          if (cue && (!views.every(Boolean) || facing.takeCue(s.tick)))
            throw Error('Repeated or unsupported cue')
          rows.push({ i, scale, offset, cue })
        }
      }
    }
    return rows
  }, places)
  const stats = {}
  for (const { offset, cue } of rows) {
    const group = (stats[Math.abs(offset)] ??= { pairs: 0, seen: 0 })
    group.pairs++
    if (cue) group.seen++
  }
  console.table(stats)
  const clear = rows.filter((r) => Math.abs(r.offset) < 10)
  const away = rows.filter((r) => Math.abs(r.offset) > 20)
  assert.equal(clear.length, 90)
  assert.ok(clear.filter((r) => r.cue).length >= 60)
  assert.ok(away.filter((r) => r.cue).length <= 3)
  assert.equal(away.filter((r) => Math.abs(r.offset) >= 90 && r.cue).length, 0)
})
