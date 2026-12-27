import { angle, clamp, distance } from './plan.ts'
import { scaleOf, type Build } from './body.ts'
import { groundedStep, rolling, turnRate } from './walking.ts'
import type { Point } from './plan.ts'

export const hz = 60
export const durations = { bow: 3, listen: 2.85, take: 2.25, return: 2.25 }
export const contact = 0.54
export const speed = 1.06
export const stanceLength = 0.418
export const tau = 2 * Math.PI

// Offset of the pelvis and pitch of the chest as weight passes from
// one foot to the next. Use the same phase for skin, pressure and ears.
export function weightShift(phase: number, motion: number) {
  const sway = Math.sin(phase + 0.05)
  return {
    sway,
    side: 0.018 * sway * motion,
    drop: (0.011 + 0.016 * Math.cos(phase) ** 2) * motion,
    pitch: 0.016 * motion,
    counter: 0.068 * motion * Math.cos(phase),
  }
}

// Both manual input and queued walks use the same acceleration, foot placement,
// turn rate and braking. A shared world can veto a step before it lands.
export type Gait = Point &
  Build & {
    yaw: number
    turn: number
    motion: number
    stride: number
    velocity?: Point
    spin?: number
  }
type Step = {
  dest?: Point
  last?: boolean
  rest?: readonly Point[]
  dir?: Point
  pace?: number
  level?: boolean
  obstructed?: (to: Point) => boolean
}
export function advanceGait(
  body: Gait,
  dt: number,
  targetYaw: number,
  { dest, last, rest, dir, obstructed, level, pace = 1 }: Step = {},
) {
  const dist = dest ? distance(body, dest) : 0
  let arrived = false,
    blocked = false,
    footfall = false
  const diff = angle(targetYaw - body.yaw)
  const maxTurn = 4.05 * dt
  if (body.spin !== undefined) body.spin = turnRate(body.spin, diff, dt, level)
  const step = body.spin === undefined ? clamp(diff, -maxTurn, maxTurn) : body.spin * dt
  body.yaw = angle(body.yaw + step)
  body.turn += (step / Math.max(dt, 1e-5) - body.turn) * (1 - Math.exp(-14 * dt))
  const ready = Math.abs(diff) < 0.43
  const moving = !!dest || !!dir
  if (body.velocity && (moving || rolling(body))) {
    const target = dest ?? (dir ? { x: body.x + dir.x, z: body.z + dir.z } : undefined)
    const result = groundedStep(
      body as Gait & { velocity: Point },
      dt,
      target,
      rest,
      pace * speed,
      diff,
      obstructed,
    )
    const before = body.stride
    body.stride = (body.stride + (result.travel * Math.PI) / (stanceLength * scaleOf(body))) % tau
    footfall = body.stride < before || (before < Math.PI && body.stride >= Math.PI)
    body.motion += (clamp(result.travel / (dt * speed)) - body.motion) * (1 - Math.exp(-16 * dt))
    arrived = result.arrived
    blocked = result.blocked
  } else if (moving && ready) {
    const dx = dest ? dest.x - body.x : dir!.x,
      dz = dest ? dest.z - body.z : dir!.z
    const unit = dest ? dist : Math.hypot(dx, dz)
    const rate = (dest && last ? Math.min(1, 0.31 + dist * 2) : 1) * pace
    const len = Math.min(unit, dt * speed * rate * (0.62 + 0.38 * body.motion))
    let x = body.x + (len * dx) / (unit || 1),
      z = body.z + (len * dz) / (unit || 1)
    if (obstructed?.({ x, z })) {
      if (dir && !obstructed({ x, z: body.z })) z = body.z
      else if (dir && !obstructed({ x: body.x, z })) x = body.x
      else {
        x = body.x
        z = body.z
        blocked = true
      }
    }
    const travel = Math.hypot(body.x - x, body.z - z)
    const before = body.stride
    body.stride = (body.stride + (travel * Math.PI) / (stanceLength * scaleOf(body))) % tau
    footfall = body.stride < before || (before < Math.PI && body.stride >= Math.PI)
    body.x = x
    body.z = z
    arrived = !!dest && !blocked && dist - len < 1e-6
    body.motion += ((travel > 1e-8 ? rate : 0) - body.motion) * (1 - Math.exp(-16 * dt))
  } else body.motion *= Math.exp(-13 * dt)

  return { moving, diff, arrived, blocked, footfall }
}
