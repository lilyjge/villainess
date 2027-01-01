// Read the solver before refreshing kinematics. MuJoCo's contact frame has
// basis vectors in rows. The normal points from geom A toward geom B.
import { xyz, zero, type Vec } from './schema.ts'
import { mj } from './mj.ts'
import type { MjContact, MjContactVec, MjData, MjModel } from '@mujoco/mujoco'

export type Push = {
  body: string
  force: Vec // N in world space
  point?: Vec // material point in the segment frame, default centre of mass
  duration: number
}
export type Load = Push & { tick: number; cancelled?: number }

// MuJoCo takes an external wrench at each body's centre of mass. Rotate
// the lever with the body each substep, while holding the force direction
// fixed in the room. Superpose pushes before the native dynamics solve.
export function applyLoads(m: MjModel, d: MjData, ids: Map<string, number>, active: Load[]) {
  const applied = d.xfrc_applied
  applied.fill(0)
  for (const { body, point, force } of active) {
    const id = ids.get(body)!,
      i = 6 * id
    for (let j = 0; j < 3; j++) applied[i + j] += force[j]
    if (!point) continue
    const rot = d.xmat,
      com = m.body_ipos
    const x = point[0] - com[3 * id],
      y = point[1] - com[3 * id + 1],
      z = point[2] - com[3 * id + 2]
    const arm = (row: number) => {
      const k = id * 9 + row * 3
      return rot[k] * x + rot[k + 1] * y + rot[k + 2] * z
    }
    const a = arm(0),
      b = arm(1),
      c = arm(2)
    applied[i + 3] += b * force[2] - c * force[1]
    applied[i + 4] += c * force[0] - a * force[2]
    applied[i + 5] += a * force[1] - b * force[0]
  }
}

export type Pulse = {
  a: number
  b: number
  point: Vec
  normal: Vec
  force: number // normal component in N
  vector: Vec // full force on B in world coordinates
  torque: Vec // free couple at point, in Nm
  mu: number
  depth: number
}
export type Impact = {
  a: number
  b: number
  first: number
  last: number
  peak: number // maximum simultaneous summed normal force for this pair
  point: Vec // centre of pressure at peak
  depth: number // maximum overlap, metres
  normalImpulse: number
  impulse: Vec // linear impulse on B, Ns
  moment: Vec // angular impulse on B about world origin, Nms
}
function world(frame: ArrayLike<number>, v: ArrayLike<number>, k: number): Vec {
  const x = v[k],
    y = v[k + 1],
    z = v[k + 2]
  return [
    frame[0] * x + frame[3] * y + frame[6] * z,
    frame[1] * x + frame[4] * y + frame[7] * z,
    frame[2] * x + frame[5] * y + frame[8] * z,
  ]
}
type Pair = { hit: Impact; pressure: number; centre: Vec }

// A speculative contact's dist is a solver parameter, sometimes much
// larger than the object itself. Ask MuJoCo about the actual gap for fast
// pairs only. Preserve individual manifold depths for discrete contacts.
type Bounds = { body: number; root: number; radius: number; half: number }
export class ContactMeter {
  private list?: MjContactVec
  private handles: MjContact[] = []
  private buffer = new Float64Array(6)
  private pairs = new Map<number, Pair>()
  private shapes: Bounds[]
  private travel: Float64Array
  private velocity!: Float64Array
  private centre!: Float64Array
  private position!: Float64Array
  private dt = 0
  contacts: Pulse[] = []
  impacts: Impact[] = []
  constructor(m: MjModel) {
    const bodies = m.geom_bodyid,
      roots = m.body_rootid,
      size = m.geom_aabb,
      radii = m.geom_rbound
    this.travel = new Float64Array(m.ngeom)
    this.shapes = Array.from({ length: m.ngeom }, (_, g) => {
      const i = 6 * g + 3
      return {
        body: 6 * bodies[g],
        root: 3 * roots[bodies[g]],
        radius: radii[g],
        half: Math.min(size[i], size[i + 1], size[i + 2]),
      }
    })
  }
  prepare(d: MjData, dt: number) {
    if (!d.ncon) return
    this.list = d.contact
    this.travel.fill(-1)
    this.dt = dt
    this.velocity = d.cvel
    this.centre = d.subtree_com
    this.position = d.geom_xpos
  }
  // The split step constructs contacts in mj_step1. Grounding and force
  // reporting visit the same rows in order. Borrow each Wasm handle once,
  // then read solved forces from efc_force only after mj_step2.
  get count() {
    return this.list?.size() ?? 0
  }
  contact(i: number) {
    return (this.handles[i] ??= this.list!.get(i)!)
  }
  release() {
    for (const c of this.handles) c.delete()
    this.handles.length = 0
    this.list?.delete()
    this.list = undefined
  }
  private sweep(g: number) {
    if (this.travel[g] >= 0) return this.travel[g]
    const { body: i, root, radius } = this.shapes[g]
    if (!i) return 0
    // cvel is expressed about the tree COM. Bound the speed of any
    // surface point by translation plus angular speed times lever arm.
    const v = this.velocity
    let offset = 0
    for (let j = 0; j < 3; j++) offset += (this.position[g * 3 + j] - this.centre[root + j]) ** 2
    const omega = Math.sqrt(v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2)
    const drift = Math.sqrt(v[i + 3] ** 2 + v[i + 4] ** 2 + v[i + 5] ** 2)
    return (this.travel[g] = (drift + omega * (Math.sqrt(offset) + radius)) * this.dt)
  }
  separated(m: MjModel, d: MjData, a: number, b: number) {
    const thickness = Math.min(this.shapes[a].half, this.shapes[b].half)
    return (
      (this.sweep(a) >= thickness || this.sweep(b) >= thickness) &&
      mj.mj_geomDistance(m, d, a, b, 1e-6, null) > 0
    )
  }
  begin() {
    this.pairs.clear()
    this.contacts = []
    this.impacts = []
  }
  sample(m: MjModel, d: MjData, step: number, final: boolean, dt: number) {
    if (!this.list) return
    // The MJCF uses elliptic cones. Each contact already occupies dim
    // consecutive rows of the solved wrench, in contact frame order.
    // Read once across the JS/Wasm boundary and zero absent components.
    const raw = d.efc_force,
      result = this.buffer
    const count = m.ngeom
    for (let i = 0, n = this.count; i < n; i++) {
      const c = this.contact(i)
      const begin = c.efc_address
      if (begin < 0 || !(raw[begin] > 0)) continue
      const dim = c.dim
      for (let k = 0; k < 6; k++) result[k] = k < dim ? raw[begin + k] : 0
      const force = result[0]
      const a = c.geom1,
        b = c.geom2,
        point = xyz(c.pos, 0),
        frame = c.frame
      const vector = world(frame, result, 0),
        torque = world(frame, result, 3)
      const dist = c.dist
      const depth = dist < 0 && !this.separated(m, d, a, b) ? -dist : 0
      if (final && force > 0.005)
        this.contacts.push({
          a,
          b,
          point,
          normal: xyz(frame, 0),
          force,
          vector,
          torque,
          mu: c.friction[0],
          depth,
        })
      const key = a * count + b
      let pair = this.pairs.get(key)
      if (!pair) {
        const hit: Impact = {
          a,
          b,
          first: step,
          last: step,
          peak: 0,
          point: zero(),
          depth: 0,
          normalImpulse: 0,
          impulse: zero(),
          moment: zero(),
        }
        this.impacts.push(hit)
        pair = { hit, pressure: 0, centre: zero() }
        this.pairs.set(key, pair)
      }
      const { hit, centre } = pair
      hit.last = step
      hit.depth = Math.max(hit.depth, depth)
      hit.normalImpulse += dt * force
      pair.pressure += force
      for (let k = 0; k < 3; k++) {
        const u = (k + 1) % 3,
          v = (k + 2) % 3
        centre[k] += force * point[k]
        hit.impulse[k] += dt * vector[k]
        hit.moment[k] += dt * (torque[k] + point[u] * vector[v] - point[v] * vector[u])
      }
    }
    for (const pair of this.pairs.values()) {
      const { hit, pressure, centre } = pair
      if (pressure > hit.peak) {
        hit.peak = pressure
        for (let k = 0; k < 3; k++) hit.point[k] = centre[k] / pressure
      }
      pair.pressure = 0
      centre.fill(0)
    }
  }
}
