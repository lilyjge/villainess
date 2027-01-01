import type { MjData } from '@mujoco/mujoco'
import { hz, metres, mul, add, sub, xyz, yaw, sides, sign, type Vec } from './schema.ts'
import { ease } from '../core/plan.ts'
import { capture } from './balance.ts'
import { leg, setpoint, type Command, type controls } from './skills.ts'
import type { Motor, Rig } from './world.ts'

// Quantized proprioception. Positions are relative to the pelvis, with
// world-aligned axes. Speed is inertial, up and spin are pelvis-local.
// Resolve lengths to 1 mm, directions to .001 and rates to .01 SI units.
// No position in the room, object ID, command or other body is recorded.
export type Reading = {
  tick: number
  support: number
  up: Vec
  spin: Vec
  speed: Vec
  upper: Vec
  ankles: Vec[]
  rates: Vec[]
  axes: Vec[]
  anchors: Vec[]
}

const rounded = (v: Vec, steps = 1000) => v.map((n) => Math.round(n * steps) / steps || 0) as Vec
const vector = (v: Vec, steps = 1000) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((n) => Number.isFinite(n) && Math.round(n * steps) / steps === n)
const vectors = (vs: Vec[], n: number, steps = 1000) =>
  Array.isArray(vs) && vs.length === n && vs.every((v) => vector(v, steps))

function measure(r: Rig, legs: Motor[], d: MjData, tick: number, support: number): Reading {
  const { qpos, qvel, xanchor, xaxis, cvel, subtree_com: com } = d
  const q = r.q,
    v = r.v
  const pelvis: Vec = [qpos[q], qpos[q + 1], qpos[q + 2]]
  const w = qpos[q + 3],
    x = qpos[q + 4],
    y = qpos[q + 5],
    z = qpos[q + 6]
  // Convert the foot's spatial velocity about the actor's COM to linear
  // velocity at the ankle, before rounding the observation.
  const rates = r.feet.map((foot, i) => {
    const k = foot * 6
    const [a, b, c] = sub(xyz(xanchor, r.ankles[i]), xyz(com, r.body))
    return rounded(
      [
        cvel[k + 3] + cvel[k + 1] * c - cvel[k + 2] * b,
        cvel[k + 4] + cvel[k + 2] * a - cvel[k] * c,
        cvel[k + 5] + cvel[k] * b - cvel[k + 1] * a,
      ],
      100,
    )
  })
  return {
    tick,
    support,
    up: rounded([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)]),
    spin: rounded([qvel[v + 3], qvel[v + 4], qvel[v + 5]], 100),
    speed: rounded([qvel[v], qvel[v + 1], qvel[v + 2]], 100),
    upper: rounded(sub(xyz(com, r.upper), pelvis)),
    ankles: r.ankles.map((j) => rounded(sub(xyz(xanchor, j), pelvis))),
    rates,
    axes: legs.map((a) => rounded(xyz(xaxis, a.j))),
    anchors: legs.map((a) => rounded(sub(xyz(xanchor, a.j), pelvis))),
  }
}

type Drive = ReturnType<typeof controls>
// Shift the trunk over the planted feet before extending the knees. Only
// the active rise command supplies timing. Direct joint orders still win.
export function prepareRise(drive: Drive, active: Command[], tick: number) {
  if (!drive.balance || drive.swing) return
  const seat = active.findLast((c) => c.kind === 'sit')
  if (!seat || seat.amount !== 0 || !seat.fade) return
  const t = (tick - seat.at) / seat.fade
  const lean = ease(t / 0.38)
  const low = 1 - ease((t - 0.38) / 0.62)
  const pose = (joint: string, value: number) => {
    const g = drive.goals[joint]
    if (g && !g.manual && g.mode === 'position') g.value = setpoint(value)
  }
  pose('bend', low * (0.45 + 0.25 * lean))
  for (const side of sides) {
    const angles = leg(
      side,
      [
        sign(side) * 0.082,
        metres.ankle - metres.pelvis + 0.445 * low,
        (0.318 - 0.055 * lean) * low,
      ],
      0,
    )
    angles.hip -= 0.22 * lean * low
    for (const [name, q] of Object.entries(angles)) pose(name + '_' + side, q)
  }
}
export class Feedback {
  readonly legs: Motor[]
  readonly delay: number
  readonly history: Reading[] = []
  constructor(r: Rig, delay = 1) {
    this.delay = delay
    this.legs = r.axes.filter((a) => /^(ankle|knee|hip)/.test(a.name))
  }
  restore(history: Reading[] | null | undefined, tick: number) {
    const n = Math.min(tick, this.delay + 1)
    if (
      !Array.isArray(history) ||
      history.length !== n ||
      !history.every(
        (f, i) =>
          f &&
          f.tick === tick - n + i &&
          Number.isInteger(f.support) &&
          f.support >= 0 &&
          f.support <= 7 &&
          vector(f.up) &&
          vector(f.upper) &&
          vector(f.spin, 100) &&
          vector(f.speed, 100) &&
          vectors(f.ankles, 2) &&
          vectors(f.rates, 2, 100) &&
          vectors(f.axes, this.legs.length) &&
          vectors(f.anchors, this.legs.length),
      )
    )
      throw Error('Incompatible balance history')
    this.history.push(...structuredClone(history))
  }
  sample(r: Rig, d: MjData, tick: number, support: number) {
    this.history.push(measure(r, this.legs, d, tick, support))
    if (this.history.length > this.delay + 1) this.history.shift()
  }
  get reading() {
    return this.history.length > this.delay ? this.history[0] : undefined
  }
  recover(r: Pick<Rig, 'scale'>, heading: number) {
    const f = this.reading
    if (!f) return
    const offset = mul(add(f.ankles[0], f.ankles[1]), -0.5)
    const step = capture(r.scale, heading, offset, f.speed)
    // A delayed lateral catch needs a wider base and more time to
    // transfer weight to the other foot than a straight step.
    if (step?.kind === 'step' && Math.abs(step.left) > Math.abs(step.forward) * 0.5) {
      step.duration = 56
      step.left = setpoint(
        Math.sign(step.left) * Math.min(0.275 * r.scale, 1.12 * Math.abs(step.left)),
      )
    }
    return step
  }
  // Hold one correction for the tick. The joint servo below this controller
  // still uses instantaneous hinge position, speed and bias compensation.
  corrections(
    r: Pick<Rig, 'scale' | 'weight' | 'upperShare'>,
    drive: Drive,
    next: Drive,
  ): [Motor, number][] {
    const f = this.reading
    if (!drive.balance || !f || f.up[1] <= 0.62 || !(f.support & 3)) return []
    const s = r.scale
    const support = f.support & 3
    const dt = (this.delay + 0.5) / hz
    const { swing } = drive
    const end = next.swing
    let sx = 0,
      sz = 0
    if (swing && end && support !== 3) {
      // Extrapolate measured relative motion to the middle of this tick.
      // A spring along the commanded heading brakes the foot near the ends
      // of the swing. Both targets come from the same active request.
      const side = swing.side === 1 ? 0 : 1
      const front = yaw([0, 0, 1], drive.target).map(setpoint)
      const stride = front[0] * swing.offset[0] + front[2] * swing.offset[2]
      const force = (n: number) => {
        const delta = end.side === swing.side ? end.offset[n] - swing.offset[n] : 0
        const rate = f.rates[side][n] - f.rates[1 - side][n]
        const spacing = f.ankles[side][n] - f.ankles[1 - side][n] + dt * rate
        const err = s * (swing.offset[n] + 0.5 * delta) - spacing
        return (
          s ** 2 *
          (-500 * s * stride * front[n] + 2000 * err + 30 * Math.sqrt(s) * (s * delta * hz - rate))
        )
      }
      sx = force(0)
      sz = force(2)
    }
    const out: [Motor, number][] = []
    for (const [i, a] of this.legs.entries()) {
      const g = drive.goals[a.name]
      if (g.manual || g.mode !== 'position') continue
      const side = a.name.endsWith('L') ? 0 : 1
      const foot = f.ankles[side],
        other = f.ankles[1 - side]
      const [x, y, z] = f.axes[i]
      const [dx, dy, dz] = sub(foot, f.anchors[i])
      let effort = 0
      if (support & (1 << side)) {
        const weight = r.weight / (support === 3 ? 2 : 1)
        const center = support === 3 ? mul(add(foot, other), 0.5) : foot
        const fx = (-center[0] * weight) / (0.95 * s)
        const fz = (-center[2] * weight) / (0.95 * s)
        const px = dx + r.upperShare * f.upper[0],
          py = dy - metres.ankle * s,
          pz = dz + r.upperShare * f.upper[2]
        effort = x * (pz * weight - py * fz) + y * (px * fz - pz * fx) + z * (py * fx - px * weight)
        if (a.name.startsWith('ankle')) {
          const j = a.name.startsWith('ankleRoll') ? 2 : 0
          const tilt = j === 2 ? -f.up[0] : f.up[2]
          effort += (-80 * tilt + 65 * Math.sqrt(s) * f.spin[j]) * s ** 4
        }
      } else if (swing?.side === (side ? -1 : 1)) {
        effort = dy * (x * sz - z * sx)
      }
      out.push([a, effort])
    }
    return out
  }
}
