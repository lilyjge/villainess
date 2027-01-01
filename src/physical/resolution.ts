// Both time resolution and the hard-contact guard are recomputed from
// the tick boundary. Rendering and the sequence of previous rates play no role.
import { hz, xyz, type Fixture } from './schema.ts'
import { mj } from './mj.ts'
import type { MjModel, MjData } from '@mujoco/mujoco'

export const factors = [1, 2, 4, 8, 16, 32]
type Free = { body: number; v: number; radius: number; mass: number; inertia: number }
type Rail = { body: number; v: number; edge: number; push: number; torque: number }
type Pair = { a: number; b: number; length: number; time: number }
const norm = (v: ArrayLike<number>, i: number) =>
  Math.sqrt(v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2)

export class Resolution {
  private free: Free[] = []
  private constrained: Rail[] = []
  private links?: { body: number; root: number; radius: number }[]
  private pairs: Pair[] = []
  private threshold = Infinity
  private speeds: Float64Array
  private speedOnly: boolean
  readonly pairTimes: [number, number][] = []
  constructor(m: MjModel, f: Fixture) {
    // Earlier recordings used a nominal pelvis radius, current speeds
    // alone and at most eight subdivisions. Preserve their integration.
    this.speedOnly = f.stepRule === 'speed'
    this.speeds = new Float64Array(m.nbody)
    const bodies = m.jnt_bodyid,
      type = m.jnt_type,
      parents = m.body_parentid
    const extents = m.geom_aabb
    const half = (g: number) => {
      const i = g * 6 + 3
      return Math.min(extents[i], extents[i + 1], extents[i + 2])
    }
    const g1 = m.pair_geom1,
      g2 = m.pair_geom2,
      ids = m.geom_bodyid,
      time = m.pair_solref
    for (let i = 0; i < m.npair; i++) {
      const a = g1[i],
        b = g2[i]
      const length = (half(a) + half(b)) / 2
      this.pairs.push({ a: ids[a], b: ids[b], length, time: time[2 * i] })
      this.threshold = Math.min(this.threshold, length / time[2 * i])
    }
    if (f.cords?.length) {
      this.links = []
      for (let body = 1; body < m.nbody; body++) {
        if (!mj.mj_id2name(m, mj.mjtObj.mjOBJ_BODY.value, body)?.startsWith('cord')) continue
        this.links.push({
          body,
          root: m.body_rootid[body],
          radius: m.geom_rbound[m.body_geomadr[body]],
        })
      }
    }
    let actor = 0
    for (let j = 0; j < m.njnt; j++) {
      const body = bodies[j]
      if (parents[body] !== 0) continue
      const v = m.jnt_dofadr[j]
      let radius = 0
      for (let g = m.body_geomadr[body]; g < m.body_geomadr[body] + m.body_geomnum[body]; g++)
        radius = Math.max(radius, m.geom_rbound[g] + Math.hypot(...xyz(m.geom_pos, g)))
      if (type[j] === mj.mjtJoint.mjJNT_FREE.value) {
        const rigid = m.body_subtreemass[body] === m.body_mass[body]
        // For a person, monitor only drift and rotation of the floating
        // pelvis. The limb motors do not act on a single free rigid body.
        if (this.speedOnly && !rigid && !this.links?.some((link) => link.body === body))
          radius = 0.12 * (f.people[actor++].scale ?? 1)
        this.free.push({
          body,
          v,
          radius,
          mass: rigid && !this.speedOnly ? m.body_mass[body] : Infinity,
          inertia: rigid && !this.speedOnly ? Math.min(...xyz(m.body_inertia, body)) : Infinity,
        })
      } else {
        const slide = type[j] === mj.mjtJoint.mjJNT_SLIDE.value
        const inverse = this.speedOnly ? 0 : 1 / (m.dof_M0[v] * hz)
        this.constrained.push({
          body,
          v,
          edge: slide ? 1 : radius,
          push: slide ? inverse : inverse * norm(m.body_ipos, 3 * body),
          torque: slide ? 0 : inverse,
        })
      }
    }
  }
  restore(m: MjModel, saved: [number, number][]) {
    const times = m.pair_solref
    for (const [i, t] of saved) {
      if (!Number.isSafeInteger(i) || !this.pairs[i] || !(t > 0 && t <= this.pairs[i].time))
        throw Error('Invalid contact time')
      times[2 * i] = t
      this.pairTimes.push([i, t])
    }
  }
  factor(m: MjModel, d: MjData) {
    const velocity = d.qvel,
      force = d.xfrc_applied
    let speed = 0
    for (const { body, v, edge, push, torque } of this.constrained) {
      // The rail and lid each have a single axis. Projecting a force
      // onto that axis can only reduce this estimate.
      const dv = norm(force, 6 * body) * push + norm(force, 6 * body + 3) * torque
      this.speeds[body] = (Math.abs(velocity[v]) + dv) * edge
      speed = Math.max(speed, this.speeds[body])
    }
    for (const { body, v, radius, mass, inertia } of this.free) {
      // Native swept contacts extrapolate velocity. Include the possible
      // change over this tick due to applied force and the off-centre couple.
      const drift = norm(velocity, v) + norm(force, 6 * body) / (mass * hz)
      const spin = norm(velocity, v + 3) + norm(force, 6 * body + 3) / (inertia * hz)
      this.speeds[body] = drift + radius * spin
      speed = Math.max(speed, this.speeds[body])
    }
    // A free end can travel faster than the first link. Transport its
    // spatial velocity from the subtree origin to the centre of mass.
    if (this.links) {
      const vel = d.cvel,
        bodyCom = d.xipos,
        rootCom = d.subtree_com
      for (const { body, root, radius } of this.links) {
        const k = 6 * body
        const dx = bodyCom[3 * body] - rootCom[3 * root],
          dy = bodyCom[3 * body + 1] - rootCom[3 * root + 1],
          dz = bodyCom[3 * body + 2] - rootCom[3 * root + 2]
        const a = vel[k],
          b = vel[k + 1],
          c = vel[k + 2]
        const drift = Math.hypot(
          vel[k + 3] + b * dz - c * dy,
          vel[k + 4] + c * dx - a * dz,
          vel[k + 5] + a * dy - b * dx,
        )
        speed = Math.max(speed, drift + radius * Math.hypot(a, b, c))
      }
    }
    const factor = factors.find((k) => speed <= 1.2 * k) ?? factors.at(-1)!
    if (this.speedOnly) return Math.min(8, factor)
    // A soft contact can compress all the way through a thin part even
    // with many steps. For fast hard pairs cap the reference time at half
    // the time to cross their combined half-thicknesses. MuJoCo's refsafe
    // lower bound stays enabled. Do not change friction or tissue compliance.
    if (this.pairTimes.length) {
      const times = m.pair_solref
      for (const [i] of this.pairTimes) times[2 * i] = this.pairs[i].time
      this.pairTimes.length = 0
    }
    if (2 * speed >= this.threshold) {
      const times = m.pair_solref
      for (let i = 0; i < this.pairs.length; i++) {
        const { a, b, length, time } = this.pairs[i]
        const approach = this.speeds[a] + this.speeds[b]
        if (approach * time > length) {
          times[2 * i] = length / approach
          this.pairTimes.push([i, times[2 * i]])
        }
      }
    }
    // About 1.7 mm of surface travel per step at the default rate, up
    // to the work limit. One substep count for the whole scene.
    return factor
  }
}
