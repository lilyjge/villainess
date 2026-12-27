import { hz, speed } from '../core/gait.ts'
import { angle, clamp, type Point } from '../core/plan.ts'
import { walkingLimits } from '../core/walking.ts'
import type { Body } from './types.ts'

// A short visual estimate. No reference to the person being followed,
// their route or a reserved position in the room.
export type Alignment = { yaw: number; pace: number; side: 1 | -1; room: number }

export function validAlignment(a: Alignment) {
  return (
    !!a &&
    Number.isFinite(a.yaw) &&
    Math.abs(a.yaw) <= Math.PI &&
    Number.isFinite(a.pace) &&
    a.pace >= 0 &&
    a.pace <= walkingLimits.fast &&
    (a.side === 1 || a.side === -1) &&
    Number.isSafeInteger(a.room) &&
    a.room >= -4 &&
    a.room <= 6
  )
}

type Lane = (mid: Point, to: Point) => boolean
export function align(
  p: Point & { yaw: number },
  target: Point,
  velocity: Point,
  clear: Lane,
  last?: Alignment,
): Alignment | undefined {
  const vx = velocity.x * hz,
    vz = velocity.z * hz
  const pace = clamp(Math.hypot(vx, vz), 0, walkingLimits.fast)
  const heading = Math.atan2(vx, vz)
  // A standing patch has no direction of travel. Ignore early noise and
  // remember the last stable heading when the other person slows down.
  if (
    !last &&
    (Math.hypot(target.x - p.x, target.z - p.z) > 3.15 ||
      pace < 0.46 ||
      Math.abs(angle(heading - p.yaw)) > 1.03)
  )
    return
  const yaw = last
    ? pace < 0.42
      ? last.yaw
      : angle(last.yaw + clamp(angle(heading - last.yaw) * 0.39, -0.29, 0.29))
    : heading
  const x = Math.sin(yaw),
    z = Math.cos(yaw)
  const cross = (p.x - target.x) * z - (p.z - target.z) * x
  const forward = (target.x - p.x) * x + (target.z - p.z) * z
  const ahead = clamp(forward + 0.48, 1.72, 2.38)
  // Check the sidestep and then the strip next to the other walker.
  // A single diagonal can falsely count their back as a blocked lane.
  const lane = (side: number) => {
    const across = side * 0.89 - cross
    const at = (d: number) => ({ x: p.x + x * d + z * across, z: p.z + z * d - x * across })
    return clear(at(0.65), at(ahead))
  }
  let side = last?.side ?? (cross > 0 ? 1 : -1)
  let open = lane(side)
  if (!open && (!last || last.room <= 0) && Math.abs(cross) < 0.39 && lane(-side)) {
    side = side === 1 ? -1 : 1
    open = true
  }
  // A jamb can have left the forward image before the shoulders have
  // cleared it. Remember a blocked margin for four extra observations.
  return {
    yaw,
    pace: last ? last.pace * 0.4 + pace * 0.6 : pace,
    side,
    room: open ? Math.min(6, (last?.room ?? 0) + 1) : -4,
  }
}

// Follow a moving offset. Match speed along the visible direction and
// separately correct lateral drift. Keep a longitudinal gap until there
// is enough lateral space, also while returning to single file.
export function besideStep(p: Body, target: Point, gap: number, m: Alignment) {
  const x = Math.sin(m.yaw),
    z = Math.cos(m.yaw)
  const ahead = (target.x - p.x) * x + (target.z - p.z) * z
  const across = (p.x - target.x) * z - (p.z - target.z) * x
  if (m.pace < 0.23 && ahead < 0.56 && Math.abs(across) > 0.64)
    return { to: target, pace: 0, yaw: p.yaw }
  const goal = m.side * 0.86 * clamp((m.room - 1) / 4)
  const safe = Math.sqrt(Math.max(0, 0.82 ** 2 - ahead ** 2))
  const narrowing = Math.abs(goal) < Math.abs(across)
  const lateral = narrowing ? Math.sign(across) * Math.max(Math.abs(goal), safe) : goal
  const behind = m.room < 2 ? gap : clamp(0.23 + (0.8 - Math.abs(across)) * 1.13, 0.23, gap)
  const vx = clamp(1.92 * (lateral - across), -0.61, 0.61)
  const vz = clamp(m.pace + 1.95 * (ahead - behind), 0, walkingLimits.fast)
  const heading = clamp(Math.atan2(vx, Math.max(0.35, vz)), -0.62, 0.62)
  const pace = Math.min(walkingLimits.fast, Math.hypot(vz, vx))
  const yaw = pace < 0.14 ? p.yaw : angle(m.yaw + heading)
  return {
    to: { x: p.x + Math.sin(yaw), z: p.z + Math.cos(yaw) },
    pace: pace < 0.125 ? 0 : pace / speed,
    yaw,
  }
}
