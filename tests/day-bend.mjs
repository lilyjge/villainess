// Sample the actual vertex weights on the day rig. Keep this separate from
// the simulator's reach tests, which work without loading any geometry.
import assert from 'node:assert/strict'
import { readModel, sampleScene } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { torso } from '../src/world/posture.ts'
import { contactTick, exchangeTicks } from '../src/world/types.ts'
import { World } from '../src/world/world.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const setup = (height, x, z) => ({
  floor: { left: -2, right: 2, far: -2, near: 2 },
  people: [{ id: 'a', x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 1.245 } }],
  tables: height ? [{ x: 0, y: 0, z: z + 0.11, width: 1, height, depth: 0.35 }] : [],
  items: [
    {
      id: 'block',
      label: 'block',
      location: { at: { x, y: height, z } },
      width: 0.09,
      height: 0.065,
      depth: 0.09,
      grip: 0.045,
      kg: 0.1,
      color: 0x158667,
    },
  ],
  cases: [],
  panels: [],
  lowReach: true,
  responsive: true,
  balanced: true,
  planted: true,
  interoception: true,
})

// At a strip through the leg, find the limits of the blue outer textile
// along the front to back axis. Sample both knees and thighs through the
// full flexion range, including depths only visited between contacts.
function coverage() {
  const cloth = rig.pieces.find((m) => m.name === 'MoonSilk')
  const legs = rig.pieces.find((m) => m.name === 'Porcelain')
  const strip = (m, i) => {
    const { skinIndex, color, position } = m.geometry.attributes
    const y = position.getY(i),
      bone = m.skeleton.bones[skinIndex.getX(i)].name
    if (y < 0.19) return false
    if (m === legs) return /^(Shin|Thigh|Skirt|Hem)/.test(bone) && y < 0.95
    return /^(Hem|Skirt|Spine)/.test(bone) && color.getX(i) < color.getZ(i) && y < 1.2
  }
  const points = new Map()
  const vertex = (i) => {
    if (!points.has(i)) points.set(i, v())
    return points.get(i)
  }
  const fabric = []
  const indices = cloth.geometry.index.array
  for (let i = 0; i < indices.length; i += 3) {
    const face = Array.from(indices.slice(i, i + 3))
    if (face.some((j) => strip(cloth, j))) fabric.push(face.map(vertex))
  }
  const probes = []
  for (let i = 0; i < legs.geometry.attributes.position.count; i++)
    if (strip(legs, i)) probes.push(i)
  assert.ok(probes.length >= 150 && fabric.length >= 5000)
  const u = v()
  return () => {
    for (const [i, target] of points) cloth.getVertexPosition(i, target)
    for (const i of probes) {
      legs.getVertexPosition(i, u)
      let front = -Infinity,
        rear = Infinity
      for (const [a, b, c] of fabric) {
        if (
          u.y < Math.min(a.y, b.y, c.y) ||
          u.y > Math.max(a.y, b.y, c.y) ||
          u.x < Math.min(a.x, b.x, c.x) ||
          u.x > Math.max(a.x, b.x, c.x)
        )
          continue
        const x = u.x - a.x,
          y = u.y - a.y,
          x1 = b.x - a.x,
          y1 = b.y - a.y,
          x2 = c.x - a.x,
          y2 = c.y - a.y
        const det = x1 * y2 - y1 * x2
        if (det === 0) continue
        const s = (x * y2 - y * x2) / det,
          t = (y * x1 - x * y1) / det
        if (s < 0 || t < 0 || s + t > 1) continue
        const z = a.z + (b.z - a.z) * s + (c.z - a.z) * t
        front = Math.max(front, z)
        rear = Math.min(rear, z)
      }
      assert.ok(
        u.z <= front + 0.0005 && u.z >= rear - 0.0005,
        'Uncovered vertex ' + i + ' at ' + u.toArray(),
      )
    }
    return probes.length
  }
}

const inside = coverage()
const metrics = {
  frames: 0,
  probes: 0,
  gap: 0,
  slip: 0,
  floor: 1,
  penetration: 0,
  elbow: 0,
  wrist: 0,
  head: 0,
  shoulder: 0,
}
const joints = ['Forearm_R', 'Forearm_L', 'Grip_R', 'Grip_L']
const pt = v()
for (const [h, z] of [
  [0, 0.45],
  [0, 0.6],
  [0.25, 0.4],
  [0.45, 0.4],
  [0.77, 0.6],
]) {
  for (const sign of [1, -1]) {
    const x = 0.18 * sign
    const w = new World(setup(h, x, z)),
      s = w.state,
      p = s.people[0]
    const hand = sign > 0 ? 'left' : 'right',
      suffix = sign > 0 ? '_L' : '_R'
    const at = { x, y: h + 0.065, z }
    w.enqueue(
      'a',
      { action: 'reach', hand, at },
      { action: 'place', hand, at: { x: 0.1 * sign, y: h, z } },
    )
    poseBody(rig, s, p)
    rig.group.updateMatrixWorld()
    const feet = ['Foot_L', 'Foot_R'].map((n) => [n, rig.world(n, v())])
    const last = joints.map((n) => rig.world(n, v()))
    for (let tick = 1; tick <= 2 * exchangeTicks; tick++) {
      w.step()
      poseBody(rig, s, p)
      rig.group.updateMatrixWorld(true)
      for (const [n, ref] of feet)
        metrics.slip = Math.max(metrics.slip, ref.distanceTo(rig.world(n, pt)))
      for (const [j, n] of joints.entries()) {
        const k = j < 2 ? 'elbow' : 'wrist'
        metrics[k] = Math.max(metrics[k], last[j].distanceTo(rig.world(n, pt)))
        last[j].copy(pt)
      }
      if (tick === contactTick || tick === contactTick + exchangeTicks) {
        const target = v(tick === contactTick ? x : 0.1 * sign, at.y, z)
        metrics.gap = Math.max(metrics.gap, rig.world('Grip' + suffix, pt).distanceTo(target))
      }
      const head = torso(p, 1.52),
        shoulder = torso(p, 1.37)
      metrics.head = Math.max(metrics.head, rig.world('Head', pt).distanceTo(head))
      shoulder.x += sign * 0.123
      metrics.shoulder = Math.max(
        metrics.shoulder,
        rig.world('UpperArm' + suffix, pt).distanceTo(shoulder),
      )
      if (h === 0 && z === 0.6 && sign === 1 && p.bend && tick <= contactTick)
        metrics.probes += inside()
      for (const m of rig.pieces) {
        const pos = m.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          if (pos.getY(i) > 1.42) continue
          m.getVertexPosition(i, pt)
          metrics.floor = Math.min(metrics.floor, pt.y)
          if (Math.abs(pt.x) < 0.5 && pt.z < z + 0.285)
            metrics.penetration = Math.max(
              metrics.penetration,
              Math.min(pt.z - z + 0.065, h - pt.y),
            )
        }
      }
      ++metrics.frames
    }
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, 2)
  }
}
console.log(metrics)
assert.ok(metrics.probes > 10000)
assert.ok(metrics.floor > -0.001 && metrics.penetration < 0.001)
assert.ok(metrics.slip < 0.001 && metrics.gap < 0.002)
assert.ok(metrics.head < 0.03 && metrics.shoulder < 0.015)
assert.ok(metrics.elbow < 0.06 && metrics.wrist < 0.045)
