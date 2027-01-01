import { clamp, ease } from '../core/plan.ts'
import { add, sub, mul, yaw, zero, sign, hz, metres, type Side, type Vec } from './schema.ts'
import type { MjData } from '@mujoco/mujoco'
import type { Rig } from './world.ts'
import type { Command, controls, Request } from './skills.ts'

// A pendulum's capture point predicts how far we would need to place
// support to arrest the current velocity. The pelvis approximates the COM.
export function recover(r: Rig, d: MjData, heading: number): Request | undefined {
  const { qpos, qvel, xanchor } = d
  const { q, v } = r
  const offset = (n: number) =>
    qpos[q + n] - (xanchor[r.ankles[0] * 3 + n] + xanchor[r.ankles[1] * 3 + n]) / 2
  return capture(r.scale, heading, [offset(0), offset(1), offset(2)], [qvel[v], 0, qvel[v + 2]])
}

export function capture(s: number, heading: number, offset: Vec, speed: Vec): Request | undefined {
  const tau = Math.sqrt((0.95 * s) / 9.81)
  if (offset[1] < 0.74 * s) return
  const [x, , z] = yaw([offset[0] + tau * speed[0], 0, offset[2] + tau * speed[2]], -heading)
  if (Math.abs(x) < 0.11 * s && z < 0.14 * s && z > -0.075 * s) return
  // Ignore sub-micrometre noise when choosing the first foot.
  const rounded = (n: number) => Math.round(n * 1e6) / 1e6 || 0
  return {
    kind: 'step',
    source: 'recovery',
    turn: 0,
    duration: 48,
    left: rounded(clamp(2 * x, -0.26 * s, 0.26 * s)),
    forward: rounded(clamp(2 * z, -0.15 * s, 0.3 * s)),
  }
}

// Plan the pelvis from the *current* command's sequence of supporting feet.
// For a linear inverted pendulum, x'' = w² (x - p), the bounded response to
// one unit step in pressure centre p is half an exponential on either side.
// Add brief opposite pressure before leaving and after arriving so the body
// starts and ends at rest. These are IK targets, never forces on the world.
export function transfer(step: Extract<Command, { kind: 'step' }>, tick: number, scale: number) {
  const { turn } = step
  const left = step.left / scale
  const forward = step.forward / scale
  const duration = step.duration / hz
  const lateral = Math.abs(left) > Math.abs(forward) * 0.5
  // Avoid lingering on one foot during a slow sideways move. Aim for
  // at most 1.1 s per pair of steps, down to a half-stance of travel.
  const pairs = Math.min(duration / 1.1, Math.abs(left) / 0.082)
  const count = lateral
    ? 2 * Math.ceil(Math.max(Math.abs(left) / 0.14, pairs)) - 1
    : Math.max(1, Math.ceil(Math.max(Math.hypot(left, forward) / 0.16, Math.abs(turn) / 0.22)))
  const time = clamp((tick - step.at) / hz, 0, duration)
  const period = duration / (count + 1)
  const start = Math.min(0.175, period * 0.33)
  const omega = Math.sqrt(9.81 / (0.95 * scale))
  const first = left < 0 ? -1 : 1
  const travel: Vec = [left, 0, forward]
  const phase = (k: number) =>
    lateral ? clamp((Math.ceil(k / 2) * 2) / (count + 1)) : clamp(k / count)
  const foot = (side: number, s: number, outward = 0) =>
    add(mul(travel, s), yaw([side * (0.082 + outward), 0, 0], s * turn))
  const response = (dt: number) =>
    dt < 0 ? Math.exp(omega * dt) * 0.5 : 1 - Math.exp(-omega * dt) * 0.5
  let root = zero(),
    departing = zero(),
    arriving = zero(),
    prev = zero()
  for (let k = 0; k <= count + 1; k++) {
    const t = clamp(k * period, start, duration - start)
    // Shift pressure 25 mm outward inside each 52 mm half-sole. This
    // unloads the other side before lifting it, even on a slow stride.
    const p = k === count + 1 ? travel : foot(k % 2 ? first : -first, phase(k), 0.025)
    const change = sub(p, prev)
    root = add(root, mul(change, response(time - t)))
    departing = add(departing, mul(change, Math.exp(-omega * t)))
    arriving = add(arriving, mul(change, Math.exp(-omega * (duration - t))))
    prev = p
  }
  const overlap = Math.exp(-omega * (duration - start))
  const divisor = (1 - Math.exp(-omega * start)) * (1 - overlap ** 2)
  const a = mul(add(departing, mul(arriving, overlap)), -1 / divisor)
  const b = mul(add(arriving, mul(departing, overlap)), 1 / divisor)
  root = add(
    root,
    add(
      mul(a, response(time) - response(time - start)),
      mul(b, response(time - duration + start) - response(time - duration)),
    ),
  )
  const k = Math.min(count, Math.floor(time / period))
  const from = k * period + (k === 0 ? start : 0.14 * period)
  const to = (k + 1) * period - (k === count ? start : 0.14 * period)
  const u = clamp((time - from) / (to - from))
  const heading = turn * ease(time / duration)
  root[1] = -0.021 * ease(Math.min(time, duration - time) / start)
  const side = k % 2 ? -first : first
  const advance = phase(k - 1) + (phase(k + 1) - phase(k - 1)) * ease(u)
  return {
    turn: heading,
    swing: {
      side,
      offset: yaw(sub(foot(side, advance), foot(-side, phase(k))), -heading),
    },
    target(side: Side) {
      const lifting = sign(side) === (k % 2 ? -first : first)
      const s = lifting ? advance : phase(k)
      const point = foot(sign(side), s)
      point[1] = lifting ? 0.041 * Math.sin(u * Math.PI) ** 2 : 0
      return {
        point: yaw(sub(point, root), -heading),
        turn: s * turn - heading,
      }
    },
  }
}

// Ideal proprioception at each physics substep. Only ctrl is written.
// Support bits 1 and 2 denote the actor's left and right sole or toe.
export function balance(
  rig: Rig,
  d: MjData,
  { goals, swing }: ReturnType<typeof controls>,
  { swing: next }: ReturnType<typeof controls>,
  error: number[],
  support: number,
  u: number,
) {
  if (!support) return
  const { ctrl, qvel, xanchor, xaxis, qpos, subtree_com: com } = d
  const s = rig.scale
  // The torso, head and arms exert a gravity moment about the pelvis.
  // Move the estimated pressure point by their mass-weighted offset.
  // Exclude the swinging leg and any separate objects in the hands.
  const shiftX = rig.upperShare * (com[rig.upper * 3] - qpos[rig.q])
  const shiftZ = rig.upperShare * (com[rig.upper * 3 + 2] - qpos[rig.q + 2])
  let sx = 0,
    sz = 0
  if (swing && next && support !== 3) {
    const i = swing.side === 1 ? 0 : 1
    const { cvel } = d
    const foot = rig.ankles[i] * 3
    const other = rig.ankles[1 - i] * 3
    // Convert world-frame spatial velocity about this body's centre of
    // mass to ankle velocity with v + omega × (ankle - centre).
    const v = (i: number, n: number) => {
      const c = rig.body * 3,
        k = rig.feet[i] * 6,
        a = rig.ankles[i] * 3
      const b = (n + 1) % 3,
        e = (n + 2) % 3
      return (
        cvel[k + 3 + n] +
        cvel[k + b] * (xanchor[a + e] - com[c + e]) -
        cvel[k + e] * (xanchor[a + b] - com[c + b])
      )
    }
    const correction = (n: number) => {
      const delta = next.side === swing.side ? next.offset[n] - swing.offset[n] : 0
      const err = s * (swing.offset[n] + delta * u) - (xanchor[foot + n] - xanchor[other + n])
      const dv = s * delta * hz - (v(i, n) - v(1 - i, n))
      return s ** 2 * (12500 * err + 250 * Math.sqrt(s) * dv)
    }
    sx = correction(0)
    sz = correction(2)
  }
  for (const a of rig.axes) {
    const g = goals[a.name]
    if (g.manual || g.mode !== 'position' || !/^(ankle|knee|hip)/.test(a.name)) continue
    const side = a.name.endsWith('L') ? 0 : 1
    const j = a.j * 3
    const foot = rig.ankles[side] * 3
    if (!(support & (1 << side))) {
      // Track the horizontal swing target relative to the planted ankle.
      if (swing && swing.side === (side ? -1 : 1)) {
        const torque = (xaxis[j] * sz - xaxis[j + 2] * sx) * (xanchor[foot + 1] - xanchor[j + 1])
        ctrl[a.u] = clamp(ctrl[a.u] + torque, -a.effort, a.effort)
      }
      continue
    }
    // Estimate the support reaction along the line from the base of
    // support to the pelvis. Counter its moment at each stance hinge.
    const dx = xanchor[foot] - xanchor[j] + shiftX
    const dy = xanchor[foot + 1] - xanchor[j + 1] - s * metres.ankle
    const dz = xanchor[foot + 2] - xanchor[j + 2] + shiftZ
    const fy = rig.weight / (support === 3 ? 2 : 1)
    const other = support === 3 ? rig.ankles[1 - side] * 3 : foot
    const fx = ((qpos[rig.q] - (xanchor[foot] + xanchor[other]) / 2) * fy) / (0.95 * s)
    const fz = ((qpos[rig.q + 2] - (xanchor[foot + 2] + xanchor[other + 2]) / 2) * fy) / (0.95 * s)
    const torque =
      (dz * fy - dy * fz) * xaxis[j] +
      (dx * fz - dz * fx) * xaxis[j + 1] +
      (dy * fx - dx * fy) * xaxis[j + 2]
    let correction = 0
    if (a.name.startsWith('ankle')) {
      // Positive ankle effort reacts in the opposite direction on the pelvis.
      const axis = a.name.startsWith('ankleRoll') ? 2 : 0
      correction = -80 * error[axis] + 70 * Math.sqrt(s) * qvel[rig.v + 3 + axis]
    }
    ctrl[a.u] = clamp(ctrl[a.u] + torque + correction * s ** 4, -a.effort, a.effort)
  }
}
