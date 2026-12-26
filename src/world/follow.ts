import { besideStep } from './alongside.ts'
import { walkingLimits } from '../core/walking.ts'
import { hz, speed } from '../core/gait.ts'
import { clamp } from '../core/plan.ts'
import type { Body } from './types.ts'

export const validGap = (gap: number) => Number.isFinite(gap) && gap >= 0.85 && gap <= 3

// Guide one step using the same brief prediction as the eyes. The
// fixation is a witnessed patch and a velocity, never another body's
// position, heading, identity or plans. No renewed sight, no next step.
export function guidedStep(p: Body, tick: number, gap: number) {
  const f = p.fixation
  if (!f?.motion?.walking || 'yaw' in f.target || tick > f.until) return
  const age = tick - f.motion.tick
  if (age < 0 || age > 10) return
  const velocity = f.motion.velocity
  const x = f.target.x + age * velocity.x
  const z = f.target.z + age * velocity.z
  if (p.active?.alignment) return besideStep(p, { x, z }, gap, p.active.alignment)
  const dx = x - p.x,
    dz = z - p.z
  const range = Math.hypot(dx, dz)
  // Match the radial component of visible motion. Slow as the patch
  // stops or comes closer. Limit each step to the remaining clearance.
  const radial = (hz * (dx * velocity.x + dz * velocity.z)) / Math.max(0.1, range)
  const closing = range - gap
  const pace = clamp(
    (0.86 * radial + 2.8 * (closing - 0.015)) / speed,
    0,
    clamp((closing * hz) / speed, 0, p.velocity ? walkingLimits.fast / speed : 1),
  )
  // A sub-step adjustment should not keep the feet shuffling in place.
  return {
    to: { x, z },
    pace: pace < 0.055 ? 0 : pace,
    yaw: range > 0.1 ? Math.atan2(dx, dz) : p.yaw,
  }
}
