import { clamp, ease, angle } from '../core/plan.ts'
import { closeHand } from './hand.ts'
import { transfer } from './balance.ts'
import {
  metres as m,
  sign,
  sides,
  type Vec,
  type Side,
  type Axis,
  add,
  sub,
  mul,
  yaw,
} from './schema.ts'

export type Order =
  | {
      kind: 'joint'
      joint: string
      mode: 'effort' | 'position' | 'velocity'
      value: number
      cap?: number
    }
  | { kind: 'reach'; side: Side; wrist: Vec; high?: boolean }
  | { kind: 'grip'; side: Side; strength: number; pinch?: boolean }
  | { kind: 'step'; left: number; forward: number; turn: number }
  | { kind: 'sit'; amount: number }
  | { kind: 'gaze'; pitch: number; yaw: number }
  | { kind: 'off'; system: 'motors' | 'balance' | 'stride' | 'recovery' | 'posture' }
  | { kind: 'speak'; words: string; level: number }
export type Command = {
  actor: number
  at: number
  cancelled?: number
  duration: number
  fade?: number
  source?: string
} & Order
export type Request = Order & { duration: number; fade?: number; source?: string }
export type Goal = {
  mode: 'effort' | 'position' | 'velocity'
  value: number
  cap?: number
  source: string
  manual?: boolean
}
export type Goals = Record<string, Goal>
// JavaScript engines may differ in the last bit of inverse trig. Specify
// nanoradian precision at the motor boundary. Never round solver state.
export const setpoint = (q: number) => Math.round(q * 1e9) / 1e9
export function bounded(a: Axis, goal: Goal, q: number, w: number, bias: number) {
  const cap = clamp(goal.cap ?? a.effort, 0, a.effort)
  const want =
    goal.mode === 'effort'
      ? goal.value
      : goal.mode === 'velocity'
        ? a.kd * (goal.value - w) + bias
        : a.kp * (clamp(goal.value, ...a.range) - q) - a.kd * w + bias
  return clamp(want, -cap, cap)
}

// The wrist target is relative to the nominal pelvis XZ and floor, in
// body metres at unit stature. Only the joint motors can make it happen.
export function arm(side: Side, wrist: Vec, high = false) {
  const [dx, dy, dz] = sub(wrist, [sign(side) * m.shoulder, 1.37, 0])
  if (high) return highArm(dx, dy, dz)
  const vertical = Math.hypot(dx, dy)
  const spread = Math.atan2(dx, -dy)
  const a = m.upper,
    b = m.forearm
  const elbow = Math.acos(clamp((vertical ** 2 + dz ** 2 - a * a - b * b) / (2 * a * b), -1, 1))
  const shoulder =
    Math.atan2(dz, vertical) - Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow))
  return {
    spread: setpoint(spread),
    shoulder: setpoint(shoulder),
    elbow: setpoint(elbow),
    wrist: setpoint(shoulder + elbow),
    wristRoll: setpoint(-spread),
  }
}

// Turn the elbow plane to reach across shoulder height. With elbow angle
// e and upper-arm twist t this supplies b sin(e) sin(t) lateral travel.
// Limit twist to the elbow bend near extension so it fades to zero as
// the arm straightens. The remaining limits match the anatomical hinges.
function highArm(dx: number, dy: number, dz: number) {
  const a = m.upper,
    b = m.forearm
  let elbow = Math.min(
    2.55,
    Math.acos(clamp((dx * dx + dy * dy + dz * dz - a * a - b * b) / (2 * a * b), -1, 1)),
  )
  const reach = b * Math.sin(elbow) * Math.sin(Math.min(elbow, 1.4))
  let spread = 0
  if (Math.abs(dx) > reach) {
    const plane = dy >= 0 ? Math.atan2(-dx, dy) : Math.atan2(dx, -dy)
    const needed = plane - Math.sign(plane) * Math.asin(reach / Math.hypot(dx, dy))
    // At shoulder height the two spread solutions point in opposite
    // directions. Ease through zero and accept a little less extension.
    const elevation = Math.atan2(Math.abs(dy), Math.abs(dx))
    spread = clamp(needed, -elevation, elevation)
  }
  const lateral = dx * Math.cos(spread) + dy * Math.sin(spread)
  const down = dx * Math.sin(spread) - dy * Math.cos(spread)
  // Keep enough bend for the lateral offset when spread is constrained.
  elbow = Math.max(elbow, Math.asin(Math.sqrt(Math.min(1, Math.abs(lateral) / b))))
  const radius = b * Math.sin(elbow),
    limit = Math.sin(1.4)
  const twist = radius ? Math.asin(clamp(lateral / radius, -limit, limit)) : 0
  const aim = Math.atan2(dz, down)
  const shoulder = clamp(
    (aim < -Math.PI / 2 ? aim + 2 * Math.PI : aim) -
      Math.atan2(radius * Math.cos(twist), a + b * Math.cos(elbow)),
    -1.4,
    2.9,
  )
  return {
    spread: setpoint(spread),
    shoulder: setpoint(shoulder),
    twist: setpoint(twist),
    elbow: setpoint(elbow),
    wrist: setpoint(clamp(shoulder + elbow, -1.55, 2.05)),
    wristRoll: setpoint(clamp(-spread, -0.94, 0.94)),
  }
}

export function leg(side: Side, foot: Vec, turn: number) {
  const [dx, dy, dz] = yaw(sub(foot, [sign(side) * 0.082, 0, 0]), -turn)
  const d = Math.hypot(dx, dy)
  const hipRoll = Math.atan2(dx, -dy)
  const a = m.thigh,
    b = m.shin
  const knee = Math.acos(clamp((d * d + dz * dz - a * a - b * b) / (2 * a * b), -1, 1))
  const hip = -Math.atan2(dz, d) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee))
  return { hipRoll, hipTurn: turn, hip, knee, ankle: -hip - knee, ankleRoll: -hipRoll }
}

type Step = Extract<Command, { kind: 'step' }>
export function gait(step: Step, tick: number, jointScale?: number) {
  if (jointScale !== undefined) {
    const path = transfer(step, tick, jointScale)
    return {
      turn: path.turn,
      swing: path.swing,
      foot(side: Side) {
        const { point, turn } = path.target(side)
        point[1] += m.ankle - m.pelvis
        return leg(side, point, turn)
      },
    }
  }
  const { left, turn } = step
  const forward = step.forward
  const sideways = Math.abs(left) > Math.abs(forward) * 0.5
  const count = sideways
    ? 2 * Math.ceil(Math.abs(left) / 0.16) - 1
    : Math.max(1, Math.ceil(Math.max(Math.hypot(left, forward) / 0.17, Math.abs(turn) / 0.23)))
  const progress = clamp((tick - step.at) / step.duration) * (count + 1)
  const swing = Math.min(count, Math.floor(progress)),
    u = progress - swing
  const first = left < 0 ? 'R' : 'L'
  const phase = sideways ? progress / (count + 1) : clamp((progress - 0.5) / count)
  const weight = (swing % 2 ? 1 : -1) * sign(first) * 0.026 * Math.sin(Math.PI * u) ** 2
  const root = add(mul([left, 0, forward], phase), yaw([weight, 0, 0], phase * turn))
  return {
    turn: turn * phase,
    foot(side: Side) {
      const lifting = (swing % 2 === 0) === (side === first)
      const land = (k: number) =>
        sideways ? clamp((Math.ceil(k / 2) * 2) / (count + 1)) : clamp(k / count)
      const s = lifting
        ? land(swing - 1) + (land(swing + 1) - land(swing - 1)) * ease(u)
        : land(swing)
      const lift = lifting ? 0.066 * Math.sin(Math.PI * u) ** 2 : 0
      const point = add(
        mul([left, 0, forward], s),
        yaw([sign(side) * 0.082, m.ankle - m.pelvis + lift, 0], s * turn),
      )
      return leg(side, yaw(sub(point, root), -turn * phase), turn * (s - phase))
    },
  }
}
export function controls(
  axes: Axis[],
  commands: Command[],
  time: number,
  heading: number,
  jointScale?: number,
  measuredAngle?: (joint: string) => number,
) {
  const goals: Goals = {}
  for (const a of axes) goals[a.name] = { mode: 'position', value: a.rest, source: 'posture' }
  const off = new Set(commands.flatMap((c) => (c.kind === 'off' ? [c.system] : [])))
  // Sources are display labels. Only untouched rest targets belong to
  // the posture controller, even if an incoming request has that name.
  const resting = off.has('posture') ? new Set(Object.values(goals)) : undefined
  let target = heading
  let swing: ReturnType<typeof transfer>['swing'] | undefined
  let raised: Set<Side> | undefined
  const group = (
    angles: Record<string, number>,
    side: Side | undefined,
    source: string,
    amount = 1,
  ) => {
    for (const [joint, q] of Object.entries(angles)) {
      const name = joint + (side ? '_' + side : '')
      goals[name] = {
        mode: 'position',
        value: goals[name].value * (1 - amount) + q * amount,
        source,
      }
    }
  }
  for (const c of commands) {
    const weight = c.fade ? ease((time - c.at) / c.fade) : 1
    const source = c.source ?? c.kind
    switch (c.kind) {
      case 'step':
        if (!off.has('stride')) {
          if (jointScale !== undefined && !c.left && !c.turn && !c.forward) break
          const walk = gait(c, time, jointScale)
          swing = walk.swing
          for (const side of sides) group(walk.foot(side), side, source)
          target = angle(heading + walk.turn)
        }
        break
      case 'sit': {
        swing = undefined
        const k = c.amount === 0 ? 1 - weight : c.amount * weight
        for (const side of sides)
          group(
            leg(side, [sign(side) * 0.082, m.ankle - m.pelvis + 0.445 * k, 0.318 * k], 0),
            side,
            source,
          )
        for (const side of sides)
          group({ elbow: 1.08, shoulder: 0.49, spread: 0.18 * sign(side) }, side, source, k)
        group({ bend: 0.45 * k }, undefined, source)
        break
      }
      case 'reach':
        // An overlapping ordinary reach fades out the earlier axial turn.
        if (c.high) (raised ??= new Set()).add(c.side)
        else if (raised?.has(c.side)) group({ twist: 0 }, c.side, source, weight)
        group(arm(c.side, c.wrist, c.high), c.side, source, weight)
        break
      case 'grip':
        group(
          goals['index_' + c.side]
            ? closeHand(c.strength, c.pinch)
            : { thumb: -0.21 + 0.66 * c.strength, curl: -0.21 + 0.66 * c.strength },
          c.side,
          source,
          weight,
        )
        break
      case 'gaze':
        group({ pitch: c.pitch, look: c.yaw }, undefined, source, weight)
        break
    }
  }
  // Manual axes always take priority over coordinated skills.
  for (const c of commands)
    if (c.kind === 'joint') {
      const weight = c.fade ? ease((time - c.at) / c.fade) : 1
      const prior = goals[c.joint]
      // A released actuator has no previous position target. Blend from
      // the measured angle instead of interpreting N·m or rad/s as radians.
      const resume =
        measuredAngle && weight < 1 && (prior.mode !== 'position' || resting?.has(prior))
      const start = c.mode === 'position' ? (resume ? measuredAngle(c.joint) : prior.value) : 0
      goals[c.joint] = {
        mode: c.mode,
        value: start + (c.value - start) * weight,
        cap: c.cap,
        source: c.source ?? 'manual',
        manual: true,
      }
    }
  for (const goal of Object.values(goals)) {
    if (goal.mode === 'position') goal.value = setpoint(goal.value)
    if (off.has('motors') || resting?.has(goal)) {
      goal.value = 0
      goal.mode = 'effort'
      goal.source = 'off'
    }
  }
  return {
    goals,
    swing: swing && { side: swing.side, offset: yaw(swing.offset, target).map(setpoint) as Vec },
    target: setpoint(target),
    balance: !off.has('motors') && !off.has('balance'),
    recover: !off.has('motors') && !off.has('recovery') && !off.has('stride'),
  }
}
