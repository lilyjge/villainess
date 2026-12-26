import { Vector3 } from 'three'
import { hz } from '../core/gait.ts'
import { depthAt } from './flow.ts'
import type { Field, Patch } from './nearby.ts'

// A rough estimate of a near pass at eye level. Two views can support
// both an approximately straight approach and a freely falling trajectory.
// Extrapolate only briefly and reject large changes of apparent size.
function approach(dt: number, prior: Patch, patch: Patch, old: Vector3, eye: Vector3) {
  if (
    patch.pixels < prior.pixels * 1.36 ||
    Math.max(patch.radius, prior.radius) > 1.46 * Math.min(patch.radius, prior.radius)
  )
    return
  const before = prior.center.clone().sub(old)
  const now = patch.center.clone().sub(eye)
  const a = before.lengthSq() * prior.pixels,
    b = now.lengthSq() * patch.pixels
  if (Math.max(a, b) > 1.95 * Math.min(a, b)) return
  const closing = (before.length() - now.length()) / dt
  if (
    closing < 1.86 ||
    closing > 16 ||
    now.length() > 2.35 ||
    patch.center.distanceTo(prior.center) < dt * 1.48
  )
    return
  const velocity = now.clone().sub(before).divideScalar(dt)
  // A sensor sees the near face. Allow for some extent behind it.
  const margin = 0.171 + Math.min(0.107, patch.radius * 0.77)
  let closest = margin,
    time = 0
  const estimate = new Vector3()
  for (let frame = 1; frame <= 23; frame++) {
    const t = frame / hz
    estimate.copy(now).addScaledVector(velocity, t)
    for (const g of [0, 9.81]) {
      estimate.y = now.y + velocity.y * t - (g * t * (dt + t)) / 2
      const d = estimate.length()
      if (d < closest) {
        closest = d
        time = frame
      }
    }
  }
  if (time > 6) return { time, closing, location: patch.center, miss: closest }
}
// Reproject the newer contour into the previous eye. A nearby
// architectural detail at the same depth should not suddenly loom
// because the head turned or a previously hidden edge appeared.
function entered(point: Vector3, { view }: Field) {
  const xy = point.clone().applyMatrix4(view.inverse.clone().invert())
  if (Math.abs(xy.x) > 0.98 || Math.abs(xy.y) > 0.98) return false
  const x = Math.floor(((xy.x + 1) * view.width) / 2),
    y = Math.floor(((xy.y + 1) * view.height) / 2)
  const metres = (z: number) => (view.near * view.far) / (view.far - z * (view.far - view.near))
  const d = metres((xy.z + 1) / 2)
  let clear = 0
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) if (metres(depthAt(view, x + i, y + j)) - d > 0.14) clear++
  return clear >= 8
}
export class Looming {
  private previous?: Field
  clear() {
    this.previous = undefined
  }
  observe(view: Field) {
    const old = this.previous
    if (old && view.tick - old.tick < 5) return
    this.previous = view
    if (!old || view.tick - old.tick > 14) return
    const dt = (view.tick - old.tick) / hz
    let best
    for (const patch of view.patches) {
      // Below this sampling density small surfaces are too easy to
      // confuse, particularly against a moving canopy.
      if (
        patch.radius < 0.04 ||
        !patch.isolated ||
        patch.fill < 0.55 ||
        Math.abs(patch.center.y - view.eye.y) > 0.76
      )
        continue
      for (const prior of old.patches) {
        if (prior.pixels < 0.00034 || prior.radius < 0.035 || !prior.isolated || prior.fill < 0.55)
          continue
        const approachCue = approach(dt, prior, patch, old.eye, view.eye)
        if (approachCue && (!best || approachCue.miss < best.miss) && entered(patch.center, old))
          best = approachCue
      }
    }
    return best
  }
}
