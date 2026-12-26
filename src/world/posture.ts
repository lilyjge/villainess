// Standing coordinates remain on the floor between the feet. The same
// timed transfer drives the rig and the position of the head and shoulders.
import { scaleOf, type Build } from '../core/body.ts'
import { weightShift } from '../core/gait.ts'
import { footPhase, walkingHips, type Footing } from './footing.ts'
import { ease } from '../core/plan.ts'
import { bank, type Inertia } from './inertia.ts'
import { protection } from './brace.ts'
import type { Point } from '../core/plan.ts'
import type { Body, Hand } from './types.ts'

export const seatTicks = 90
export const seatBack = 0.54
export const seatLow = 0.4
export const seatHigh = 0.51
export const seatInset = 0.164
export type Support = { surface: number; height: number; descent: number }
export const dropAt = (height: number) => 0.977 - (height + 0.101)

export function posture(support: Support, size = 1) {
  const height = support.height / size
  const t = support.descent / seatTicks
  const weight = ease((t - 0.12) / 0.81)
  const lean = 0.46 * ease(t / 0.38) * ease((1 - t) / 0.57) + 0.049 * weight
  const drop = dropAt(height) * weight
  const back = seatBack * weight
  return { drop, back, weight, lean, height }
}
export type Posture = ReturnType<typeof posture>
// Sagittal posture on a fixed base. The joint spacings below are the
// protagonist's bind-pose measurements in metres. Segment rotations are
// absolute in body space, just as they are in the analytic rig.
// A forward reach lowers the hips much less than picking up from the
// floor. Express both depths in the same fraction of a full knee bend.
export const leanDepth = 0.09

export function crouch(weight: number, incline = false) {
  if (incline) {
    const t = weight / leanDepth
    return {
      drop: 0.716 * weight,
      back: 0.038 * t,
      hip: 0.23 * t,
      spine: 0.544 * t,
      chest: 0.692 * t,
      neck: 0.256 * t,
    }
  }
  // Lead with the pelvis for a shallow stoop, then fold the knees to get
  // lower. The weight returns over both feet as the hips approach heel level.
  const lead = 4 * weight * (1 - weight)
  return {
    drop: 0.716 * weight,
    back: 0.154 * weight + 0.176 * lead,
    hip: 0.83 * weight + 0.119 * lead,
    spine: 1.05 * weight + 0.33 * lead,
    chest: 1.09 * weight + 0.464 * lead,
    neck: 0.57 * weight + 0.174 * lead,
  }
}

export function shoulderAt(p: Body, hand: Hand) {
  const at = torso(p, p.bend ? 1.37 : 1.35),
    side = (hand === 'left' ? 0.123 : -0.123) * scaleOf(p)
  return { x: at.x + Math.cos(p.yaw) * side, y: at.y, z: at.z - Math.sin(p.yaw) * side }
}

type Trunk = Point &
  Build & {
    yaw: number
    support?: Support
    bend?: number
    brace?: Body['brace']
    inertia?: Inertia
    motion?: number
    stride?: number
    feet?: Footing
    active?: { incline?: true } | null
    recovery?: { active: { incline?: true } }
  }
// Use the same spine, chest and neck lengths for the physical head,
// the ears and the visual pose. The planted base does not slide.
export function torso(p: Trunk, y: number, incline?: boolean) {
  const at = axis(p, y, incline)
  const size = scaleOf(p)
  if (size === 1) return at
  return { x: p.x + size * (at.x - p.x), y: at.y * size, z: p.z + size * (at.z - p.z) }
}
function axis(p: Trunk, y: number, incline?: boolean) {
  const origin = column(p, y, incline)
  if (!p.brace && !p.inertia) return origin
  const guard = protection(p)
  const lean = bank(p)
  const shift =
    p.inertia && p.motion && p.motion > 1e-7
      ? weightShift(p.feet ? footPhase(p.feet) : (p.stride ?? 0), p.motion)
      : undefined
  if (!guard?.back && !lean && !shift) return origin
  const tilt = (guard?.roll ?? 0) + (lean?.roll ?? 0)
  const back = (guard?.back ?? 0) - (lean?.pitch ?? 0)
  let side = shift?.side ?? 0,
    forward = 0
  if (shift) {
    origin.y -= shift.drop
    if (p.feet && !p.support && !p.bend) {
      const hips = walkingHips(p, p.feet, shift.side, shift.drop, shift.counter)
      origin.y -= hips.sink
      side = hips.lateral
      forward = hips.fore
    }
    const length = Math.max(0, Math.min(y, 1.083) - 0.977)
    side += length * Math.sin(0.78 * shift.side)
  }
  function turn(lo: number, hi: number, k: number, hip = 0, chest = 0) {
    const length = Math.max(0, Math.min(y, hi) - lo)
    const roll = tilt * k + hip,
      pitch = -back * k + chest
    side -= Math.sin(roll) * length
    forward += Math.cos(roll) * Math.sin(pitch) * length
    origin.y -= length * (1 - Math.cos(roll) * Math.cos(pitch))
  }
  turn(1.083, 1.203, 0.55, 0.48 * (shift?.side ?? 0))
  turn(1.203, 1.422, 1, 0, shift?.pitch)
  turn(1.422, 1.52, 0.85)
  const length = Math.max(0, Math.min(y, 1.587) - 1.52)
  if (length && guard?.back) {
    const x = -Math.sin(guard.tip) * length
    const upright = length * Math.cos(guard.tip)
    const z = Math.sin(guard.duck) * upright
    side += Math.cos(guard.turn) * x + Math.sin(guard.turn) * z
    forward += Math.cos(guard.turn) * z - Math.sin(guard.turn) * x
    origin.y += Math.cos(guard.duck) * upright - length
  }
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw)
  origin.x += c * side + s * forward
  origin.z += c * forward - s * side
  return origin
}

function column(
  p: Trunk,
  y: number,
  incline: boolean = !!(p.active ?? p.recovery?.active)?.incline,
) {
  if (p.bend) {
    const b = crouch(p.bend, incline)
    let above = y - b.drop,
      forward = -b.back
    const segment = (start: number, end: number, turn: number) => {
      const length = Math.max(0, Math.min(y, end) - start)
      above -= length * (1 - Math.cos(turn))
      forward += length * Math.sin(turn)
    }
    segment(0.977, 1.083, b.hip)
    segment(1.083, 1.203, b.spine)
    segment(1.203, 1.422, b.chest)
    segment(1.422, 1.52, b.neck)
    return { x: p.x + forward * Math.sin(p.yaw), y: above, z: p.z + forward * Math.cos(p.yaw) }
  }
  if (!p.support) return { x: p.x, y, z: p.z }
  const { lean, drop, back } = posture(p.support, scaleOf(p))
  const dy = Math.max(0, Math.min(0.34, y - 1.083))
  const offset = dy * Math.sin(lean) - back
  return {
    x: p.x + offset * Math.sin(p.yaw),
    y: y - drop - dy * (1 - Math.cos(lean)),
    z: p.z + offset * Math.cos(p.yaw),
  }
}
