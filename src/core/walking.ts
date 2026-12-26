import { angle, clamp, distance, type Point } from './plan.ts'

// Horizontal ground velocity in metres per second. The feet provide a
// bounded change of velocity, then the room can veto the attempted step.
// This is an active walker, with no downhill, sliding or balance failure.
export const walkingLimits = {
  fast: 1.43,
  push: 1.65,
  brake: 2.1,
  redirect: 2.75,
  halt: 3.45,
}
export function atRestOnFoot() {
  return { x: 0, z: 0 }
}
export function rolling(p: { velocity?: Point }) {
  return !!p.velocity && (p.velocity.x !== 0 || p.velocity.z !== 0)
}

// Semi-implicit Euler. At a trial speed v, n positive steps before
// stopping cover dt * (n v - n(n-1) brake dt / 2). Invert this sum so
// the last step stops exactly on the goal without teleporting or creep.
export function brakingLimit(metres: number, dt: number, brake: number) {
  if (!(metres > 0)) return 0
  const dv = brake * dt
  const n = Math.max(1, Math.ceil(Math.sqrt(0.25 + (2 * metres) / (dt * dv)) - 0.5))
  return metres / (n * dt) + ((n - 1) * dv) / 2
}

function approach(p: Point, goal: Point, limit: number) {
  const d = distance(p, goal)
  if (d <= limit) return goal
  return { x: p.x + ((goal.x - p.x) * limit) / d, z: p.z + ((goal.z - p.z) * limit) / d }
}

// Check the next bends within stopping distance. Collinear intermediate
// points cost no speed. The tighter the corner, the slower the approach.
function clearance(p: Point, dest: Point, rest: readonly Point[] | undefined, dt: number) {
  let d = distance(p, dest)
  let limit = walkingLimits.fast
  let heading = Math.atan2(dest.x - p.x, dest.z - p.z)
  if (rest) {
    for (const next of rest) {
      if (d > 0.62) return limit
      const step = distance(dest, next)
      if (step < 1e-7) continue
      const yaw = Math.atan2(next.x - dest.x, next.z - dest.z)
      const bend = Math.abs(angle(yaw - heading))
      if (bend > 0.21) {
        const exit = clamp((0.68 - bend) * 2.1)
        limit = Math.min(limit, Math.sqrt(2 * walkingLimits.brake * d + exit * exit))
      }
      d += step
      dest = next
      heading = yaw
    }
  }
  return Math.min(limit, brakingLimit(d, dt, walkingLimits.brake))
}

type Moving = Point & { velocity: Point }
export function groundedStep(
  p: Moving,
  dt: number,
  dest: Point | undefined,
  rest: readonly Point[] | undefined,
  pace: number,
  turn: number,
  obstructed?: (to: Point) => boolean,
) {
  const { fast, push, brake, redirect, halt } = walkingLimits
  const v = p.velocity,
    prior = Math.hypot(v.x, v.z)
  const left = dest ? distance(p, dest) : 0
  const aim =
    dest && left > 1e-7 ? { x: (dest.x - p.x) / left, z: (dest.z - p.z) / left } : undefined
  const cruise =
    dest && aim
      ? Math.min(fast, pace, clearance(p, dest, rest, dt)) * clamp((0.85 - Math.abs(turn)) / 0.5)
      : 0
  const desired = aim && cruise ? { x: cruise * aim.x, z: cruise * aim.z } : atRestOnFoot()
  const across = aim ? Math.abs(aim.x * v.z - aim.z * v.x) : 0
  const change = !dest || !pace ? halt : across > 0.18 ? redirect : cruise < prior ? brake : push
  let velocity = approach(v, desired, dt * change)
  let to = { x: p.x + velocity.x * dt, z: p.z + velocity.z * dt }
  const remaining = dest ? distance(to, dest) : Infinity
  const end = !rest?.length
  // On a sampled curve a step can cover more than the distance to a
  // waypoint. Advance the path, without snapping the feet to that knot.
  let arrived = false
  if (dest) {
    if (!end) arrived = remaining < 0.012 || (left < 0.035 && remaining > left)
    else if (remaining < 1e-7 || (left < 0.00001 && prior < 0.05)) {
      to = dest
      velocity = atRestOnFoot()
      arrived = true
    }
  }
  if (obstructed?.(to)) {
    p.velocity = atRestOnFoot()
    return { arrived: false, blocked: true, travel: 0 }
  }
  const travel = distance(p, to)
  p.x = to.x
  p.z = to.z
  p.velocity = velocity
  return { arrived, blocked: false, travel }
}
