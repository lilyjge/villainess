// Standing coordinates remain on the floor between the feet. The same
// timed transfer drives the rig and the position of the head and shoulders.
import { ease } from '../core/plan.ts'
import type { Point } from '../core/plan.ts'

export const seatTicks = 90
export const seatBack = 0.54
export const seatLow = 0.4
export const seatHigh = 0.51
export const seatInset = 0.164
export type Support = { surface: number; height: number; descent: number }
export const dropAt = (height: number) => 0.977 - (height + 0.101)

export function posture(support: Support) {
  const t = support.descent / seatTicks
  const weight = ease((t - 0.12) / 0.81)
  const lean = 0.46 * ease(t / 0.38) * ease((1 - t) / 0.57) + 0.049 * weight
  const drop = dropAt(support.height) * weight
  const back = seatBack * weight
  return { drop, back, weight, lean, height: support.height }
}
export type Posture = ReturnType<typeof posture>
export function torso(p: Point & { yaw: number; support?: Support }, y: number) {
  if (!p.support) return { x: p.x, y, z: p.z }
  const { lean, drop, back } = posture(p.support)
  const dy = Math.max(0, Math.min(0.34, y - 1.083))
  const offset = dy * Math.sin(lean) - back
  return {
    x: p.x + offset * Math.sin(p.yaw),
    y: y - drop - dy * (1 - Math.cos(lean)),
    z: p.z + offset * Math.cos(p.yaw),
  }
}
