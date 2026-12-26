import { Vector3, Vector4 } from 'three'
import { contours, distance } from './orient.ts'
import { depthAt, type Surface } from './flow.ts'
import type { XYZ } from '../world/types.ts'

export type DirectionCue = { point: XYZ; bearing: number; side: 1 | -1 }

// Keep the previous grid for replay. Sampling only a few stripes can
// confuse movement of the mouth or lashes with a change of direction.
const coarseY = [0.065, 0.035, 0.005, -0.025, -0.055]
const coarseX = [0.016, 0.026, 0.036, 0.046, 0.056, 0.066, 0.076]

// A coarse lateral cue in the observer's own view. Require two signals
// at one visible silhouette. A brighter cheek relative to the hairline,
// and a narrow projecting surface beside and below it. Neither a gaze
// target nor a command or an object label is available to this estimator.
export function gestureSamples(
  view: Surface,
  light: Uint8Array,
  heading: number,
  dense = true,
): DirectionCue[] {
  const { width, height, inverse } = view
  if (light.length !== width * height) throw Error('Mismatched gesture exposure')
  const project = inverse.clone().invert()
  const at = new Vector4(),
    v = new Vector3()
  const patches = contours(view, { side: 0, heading, headroom: true })
  const signals: DirectionCue[] = []
  for (const { point: c, bearing } of patches) {
    const sn = Math.sin(bearing),
      cs = Math.cos(bearing)
    const eye = at.set(c.x, c.y, c.z, 1).applyMatrix4(project).w
    if (eye < 1.1 || eye > 4.4) continue
    // Project a metric grid on the plane facing these eyes. Every
    // accepted pixel is on the first surface at the measured depth.
    function sample(x: number, h: number, limit: number) {
      at.set(c.x + x * cs, c.y + h, c.z - x * sn, 1).applyMatrix4(project)
      const u = Math.floor(((1 + at.x / at.w) * width) / 2)
      const row = Math.floor(((1 + at.y / at.w) * height) / 2)
      if (
        at.w <= 0 ||
        u < 0 ||
        row < 0 ||
        u >= width ||
        row >= height ||
        Math.abs(distance(view, u, row) - at.w) > limit
      )
        return -1
      return row * width + u
    }
    let contrast = 0,
      rows = 0
    for (let row = 0; row < (dense ? 13 : 5); row++) {
      const y = dense ? 0.065 - 0.01 * row : coarseY[row]
      let left = 0,
        right = 0,
        n = 0
      for (let column = 0; column < (dense ? 13 : 7); column++) {
        const x = dense ? 0.016 + 0.005 * column : coarseX[column]
        const a = sample(x, y, 0.13),
          b = sample(-x, y, 0.13)
        if (a < 0 || b < 0) continue
        left += light[a]
        right += light[b]
        n++
      }
      if (n >= (dense ? 5 : 3)) {
        rows++
        contrast += (left - right) / (left + right + 1)
      }
    }
    if (rows < (dense ? 8 : 3) || Math.abs(contrast) < 0.13 * rows) continue
    const side = contrast > 0 ? 1 : -1
    // Find the farthest part of the visible extension from the
    // contour's vertical axis. Exclude large surfaces and isolated
    // specks. Use metre offsets so both sensor resolutions agree.
    let far = 0
    const area = []
    for (let h = -0.09; h >= -0.52; h -= 0.013) {
      for (let x = -0.91; x <= 0.91; x += 0.013) {
        const pixel = sample(x, h, 0.76)
        if (pixel < 0) continue
        const u = pixel % width,
          row = Math.floor(pixel / width)
        v.set(
          (2 * u + 1) / width - 1,
          (2 * row + 1) / height - 1,
          2 * depthAt(view, u, row) - 1,
        ).applyMatrix4(inverse)
        const dx = v.x - c.x,
          dz = v.z - c.z,
          y = v.y - c.y
        const across = dx * cs - dz * sn,
          front = -dx * sn - dz * cs
        const radius = Math.hypot(front, across)
        if (front < -0.085 || y > -0.09 || y < -0.49 || radius > 0.735 || radius < 0.295) continue
        area.push({ across, radius, y })
        far = Math.max(far, radius)
      }
    }
    if (area.length < 20 || area.length > 650 || far < 0.36) continue
    const tip = area.filter((a) => a.radius >= far - 0.055)
    if (tip.length < 6 || tip.length > 150) continue
    const lateral = tip.reduce((n, a) => n + a.across, 0) / tip.length
    const level = tip.reduce((n, a) => n + a.y, 0) / tip.length
    if (side * lateral < 0.12 || level < -0.4) continue
    signals.push({ point: c, bearing, side })
  }
  return signals
}
