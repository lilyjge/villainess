// The movement clock is headless. Here we check the exported skin as well
// as the paired ankle targets across turns, seating, carrying and braking.
import assert from 'node:assert/strict'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { limb } from '../src/world/footing.ts'
import { angle } from '../src/core/plan.ts'
import { directStep } from '../src/world/sequence.ts'
import { World } from '../src/world/world.ts'
import { Rounds } from '../src/day/rounds.ts'
import { hz } from '../src/world/types.ts'
import qing from '../src/day/qing.json' with { type: 'json' }

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const steps = process.argv.includes('--steps')
const days = steps ? stepping() : new Rounds(process.argv.includes('--qing') ? qing : undefined)
function stepping() {
  const world = new World({
    floor: { left: -12, right: 12, near: 12, far: -12 },
    people: [-2.63, 0, 1.2, Math.PI].map((yaw, i) => ({
      id: String(i),
      x: 5 * i - 7.5,
      z: 0,
      yaw,
    })),
    cases: [],
    panels: [],
    items: [],
    tables: [],
    momentum: true,
    pivots: true,
    inertia: true,
    planted: true,
    balanced: true,
    interoception: true,
    eyeHead: true,
    responsive: true,
  })
  const moves = new Map([
    [0, [1.46, 0]],
    [213, [-1.46, 0]],
    [418, [0, -1.46]],
    [586, [0, 1.46]],
    [741, [1, -1]],
    [880, [-1, 1]],
    [966, [1, 0]],
    [997, [-1, 0]],
    [1082, [0, -1.2]],
  ])
  return {
    world,
    step() {
      const t = world.state.tick
      for (const [i, p] of world.state.people.entries()) {
        const move = moves.get(t)
        if (!move && t !== 1130) continue
        world.cancel(p.id)
        if (move) assert.ok(world.enqueue(p.id, directStep(p, move[0] * (i % 2 ? 1 : -1), move[1])))
      }
      world.step()
    },
  }
}
const { people } = days.world.state
const seconds = Number(process.argv[2] ?? 42)
assert.ok(seconds >= 20 && Number.isFinite(seconds))
const metrics = {
  poses: 0,
  meshes: 0,
  ankleDrift: 0,
  swingMax: 0,
  shoeDrift: 0,
  hem: 1,
  soleGap: 1,
  floor: 1,
  air: 0,
}
const last = people.map(() => ({}))
const low = []
const vertex = v()
for (const m of rig.pieces) {
  const pos = m.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0.15) continue
    const shoe = m.name === 'SilkFloss'
    const sole = shoe && pos.getY(i) < 0.012
    low.push({
      m,
      i,
      shoe,
      sole,
      left: pos.getX(i) > 0,
      prior: sole ? people.map(() => v()) : null,
    })
  }
}
assert.ok(low.filter((p) => p.sole).length > 200)
const legs = ['Foot_L', 'Foot_R']
for (let t = 0; t < seconds * hz; t++) {
  for (const [j, p] of people.entries()) {
    poseBody(rig, days.world.state, p)
    const feet = legs.map((name) => rig.world(name, v()))
    const prev = last[j]
    if (t) {
      const delta = feet.map((a, i) => a.distanceTo(prev.feet[i]))
      metrics.ankleDrift = Math.max(metrics.ankleDrift, Math.min(...delta))
      metrics.swingMax = Math.max(metrics.swingMax, ...delta)
    }
    prev.feet = feet
    metrics.poses++
    // The first 20 seconds include the turn into the doorway and the
    // entire sit-stand cycle. Use every tick for the skin in this window.
    if (t >= 20 * hz) continue
    rig.group.updateMatrixWorld(true)
    const a = limb(p, p.feet, 'left'),
      b = limb(p, p.feet, 'right')
    const yaw = p.yaw + a.yaw + angle(b.yaw - a.yaw) / 2
    const nx = Math.cos(yaw),
      nz = -Math.sin(yaw)
    let left = Infinity,
      right = -Infinity,
      shoeBase = 1
    const drift = [0, 0]
    for (const s of low) {
      s.m.getVertexPosition(s.i, vertex).applyMatrix4(s.m.matrixWorld)
      if (!s.shoe) {
        metrics.hem = Math.min(metrics.hem, vertex.y)
        continue
      }
      shoeBase = Math.min(shoeBase, vertex.y)
      if (!s.sole) continue
      const offset = vertex.x * nx + vertex.z * nz
      if (s.left) left = Math.min(left, offset)
      else right = Math.max(right, offset)
      const k = s.left ? 0 : 1
      if (t) drift[k] = Math.max(drift[k], s.prior[j].distanceTo(vertex))
      s.prior[j].copy(vertex)
    }
    metrics.soleGap = Math.min(metrics.soleGap, left - right)
    metrics.shoeDrift = Math.max(metrics.shoeDrift, Math.min(...drift))
    metrics.floor = Math.min(metrics.floor, shoeBase)
    metrics.air = Math.max(metrics.air, shoeBase)
    metrics.meshes++
  }
  days.step()
}
console.log(metrics)
assert.ok(metrics.ankleDrift < 0.001)
assert.ok(metrics.shoeDrift < 0.001)
assert.ok(metrics.swingMax < 0.078)
assert.ok(metrics.hem > 0 && metrics.soleGap > 0)
assert.ok(metrics.floor > -0.001 && metrics.air < 0.001)
