import { Vector3 } from 'three'
import { clearance, distance, type Point } from '../core/plan.ts'
import { depthAt, type Surface } from './flow.ts'

type Stance = { gap: number; facing?: number }

// Estimate the space for a stance from the actor's earlier visible
// surfaces only. A hand, a ledge or a person can give a misleading
// estimate. Never inspect another position or follow the target.
export function spaceToStand(view: Surface, p: Point, target: Point, gap: number): Stance {
  const r = distance(p, target)
  if (!Number.isFinite(gap) || gap < 0.4 || gap >= 3 || r <= gap) return { gap }
  const dx = (p.x - target.x) / r,
    dz = (p.z - target.z) / r
  const margin = clearance + 0.014,
    step = Math.min(0.31, r - gap)
  const x = target.x + dx * gap,
    z = target.z + dz * gap
  const { width, height, inverse } = view
  const stride = Math.max(1, Math.floor(height / 140))
  const sx = 2 * (view.sample?.x ?? 0.5),
    sy = 2 * (view.sample?.y ?? 0.5)
  const hit = new Vector3()
  const near: number[] = []
  for (let j = 0; j < height; j += stride) {
    for (let i = 0; i < width; i += stride) {
      const d = depthAt(view, i, j)
      if (d <= 0 || d >= 1) continue
      hit.set((2 * i + sx) / width - 1, (2 * j + sy) / height - 1, 2 * d - 1).applyMatrix4(inverse)
      const u = hit.x - x,
        v = hit.z - z
      if (
        hit.y < 0.03 ||
        hit.y > 1.75 ||
        Math.abs(u) > margin + step ||
        Math.abs(v) > margin + step
      )
        continue
      near.push(u, v)
    }
  }
  // Prefer the original landing, then trade a short sidestep against
  // drifting too far from the intended reach. Ignore isolated pixels.
  function clear(u: number, v: number) {
    let votes = 0
    for (let i = 0; i < near.length; i += 2) {
      if (Math.abs(near[i] - u) <= margin && Math.abs(near[i + 1] - v) <= margin && ++votes >= 3)
        return false
    }
    return true
  }
  if (clear(0, 0)) return { gap }
  let best: Stance = { gap },
    cost = Infinity
  const yaw = Math.atan2(-dx, -dz)
  for (let cm = 0; cm <= 24; cm++) {
    const stop = gap + cm / 100
    if (stop >= r || stop > 3 || stop >= cost) break
    for (let i = -15; i <= 15; i++) {
      const facing = yaw + (i * Math.PI) / 90
      const u = -Math.sin(facing) * stop - dx * gap
      const v = -Math.cos(facing) * stop - dz * gap
      const shift = Math.hypot(u, v)
      const score = stop + 0.21 * shift
      if (shift > step || score >= cost || !clear(u, v)) continue
      cost = score
      best = i === 0 ? { gap: stop } : { gap: stop, facing }
    }
  }
  // Too little visible space even after a short step? Keep the original
  // attempt and let actual contact determine the result.
  return best
}
