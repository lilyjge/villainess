// Sample the actual skin, including corrective targets, at every body tick
// in both directions. The gesture clock must stay independent of the seat.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
await visualWorker(async (page) => {
  const checks = await page.evaluate(async () => {
    const { loadModel, v, Rig } = await import('/src/motion/rig.ts')
    const { poseBody } = await import('/src/motion/body.ts')
    const { World } = await import('/src/world/world.ts')
    const { seatTicks, seatBack, seatInset, seatLow, seatHigh } =
      await import('/src/world/posture.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const rig = new Rig(model),
      bystander = new Rig(model)
    const original = rig.pieces.map((m) => m.geometry)
    const checks = []
    const edge = seatInset - seatBack
    const vertex = v()
    for (const h of [seatLow, 0.45, seatHigh]) {
      const s = new World({
        people: [{ id: 'a', x: 0, z: 0, yaw: 0 }],
        floor: { left: -5, right: 5, near: 5, far: -5 },
        cases: [],
        panels: [],
        items: [],
        responsive: true,
        tables: [{ x: 0, y: 0, z: edge - 0.24, width: 1.6, height: h, depth: 0.48 }],
      }).state
      const p = s.people[0]
      const pose = () => {
        poseBody(rig, s, p)
        rig.group.updateMatrixWorld(true)
      }
      pose()
      const feet = ['Foot_L', 'Foot_R'].map((b) => rig.world(b, v()))
      const metrics = { height: h, floor: 2, contact: 1, slip: 0, penetration: 0, frames: 0 }
      for (let t = 0; t <= seatTicks * 2; t++) {
        const descent = seatTicks - Math.abs(t - seatTicks)
        if (!descent) delete p.support
        else p.support = { surface: 0, height: h, descent }
        s.tick = 73 + t
        pose()
        if (bystander.pieces.some((m, i) => m.geometry !== original[i]))
          throw Error('Shared mesh changed')
        if (!descent && rig.pieces.some((m, i) => m.geometry !== original[i]))
          throw Error('Lost bind mesh')
        for (const [i, name] of ['Foot_L', 'Foot_R'].entries())
          metrics.slip = Math.max(metrics.slip, feet[i].distanceTo(rig.world(name, v())))
        for (const m of rig.pieces) {
          const pos = m.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) > 1.42) continue
            m.getVertexPosition(i, vertex)
            metrics.floor = Math.min(metrics.floor, vertex.y)
            if (vertex.z < edge && vertex.z > edge - 0.48 && Math.abs(vertex.x) < 0.8) {
              if (t === seatTicks)
                metrics.contact = Math.min(metrics.contact, Math.abs(h - vertex.y))
              if (vertex.y < h && metrics.penetration < h - vertex.y) {
                metrics.penetration = h - vertex.y
                metrics.at = [m.name, t]
              }
            }
          }
        }
        metrics.frames++
      }
      checks.push(metrics)
    }
    return checks
  })
  console.log(JSON.stringify(checks, null, 2))
  for (const m of checks) {
    assert.ok(m.slip < 0.001)
    assert.ok(m.floor > -0.001)
    assert.ok(m.penetration < 0.001)
    assert.ok(m.contact < 0.01)
  }
})
