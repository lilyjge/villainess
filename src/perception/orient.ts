import { Vector3, Vector4 } from 'three'
import { angle } from '../core/plan.ts'
import { depthAt, type Surface } from './flow.ts'
import type { SpeechMotion } from './speech-motion.ts'
import type { Sector, XYZ } from '../world/types.ts'

// An intelligible voice supplies one quadrant. Look for an upright contour
// in that sector of this eye's visible depth image. No actor list, timbre,
// hidden geometry or skin / clothing colours. A similar shape can fool it.
export function distance(view: Surface, x: number, y: number) {
  const { near, far } = view
  return (near * far) / (far - depthAt(view, x, y) * (far - near))
}

// A recorded exposure is immutable. Different tasks may inspect the
// same depth edges at different bearings. Cache only the measured spans
// on that exposure, leaving the search, evidence and attribution separate.
const edges = new WeakMap<Surface, number[]>()
function scan(view: Surface) {
  const previousSpans = edges.get(view)
  if (previousSpans) return previousSpans
  const { width, height } = view
  const spans: number[] = []
  // A short vertical stride leaves enough rows even on the smaller sensor.
  const step = Math.max(1, Math.floor(height / 100))
  for (let y = 0; y < height; y += step) {
    let start = -1,
      previous = distance(view, 0, y)
    for (let x = 1; x < width; x++) {
      const d = distance(view, x, y)
      if (previous - d > 0.14) start = x
      if (d - previous > 0.14 && start >= 0) {
        if (x - start >= 5) spans.push(start, x - 1, y)
        start = -1
      }
      previous = d
    }
  }
  edges.set(view, spans)
  return spans
}

export type Search = Sector & { headroom?: boolean }
export function contours(view: Surface, sector?: Search) {
  const { width, height, inverse } = view
  const project = inverse.clone().invert()
  const point = (x: number, y: number) =>
    new Vector3(
      (2 * (x + 0.5)) / width - 1,
      (2 * (y + 0.5)) / height - 1,
      2 * depthAt(view, x, y) - 1,
    ).applyMatrix4(inverse)
  const origin = new Vector4(0, 0, 1, 0).applyMatrix4(inverse)
  const eyeX = origin.x / origin.w,
    eyeZ = origin.z / origin.w
  const projected = new Vector4()
  const patches: { point: XYZ; score: number; bearing: number }[] = []
  function check(left: number, right: number, y: number) {
    if (right - left < 4) return
    const mid = (left + right) >> 1
    const d = distance(view, mid, y)
    if (d < 0.46 || d > 5.6) return
    const c = point(mid, y)
    if (c.y < 1.04 || c.y > 1.69) return
    const bearing = Math.atan2(c.x - eyeX, c.z - eyeZ)
    const error = sector
      ? Math.abs(angle(bearing - sector.heading - (sector.side * Math.PI) / 2))
      : Math.abs(mid / width - 0.5)
    if (error > 0.84) return
    const w = point(left, y).distanceTo(point(right, y))
    if (w < 0.124 || w > 0.26) return
    // Test the surround in metres. Require a gap above and to both sides,
    // continuity underneath and a wider base. Project back into THIS image.
    const dx = Math.cos(bearing),
      dz = -Math.sin(bearing)
    function offset(side: number, up: number) {
      projected.set(c.x + side * dx, c.y + up, c.z + side * dz, 1).applyMatrix4(project)
      const x = Math.floor(((1 + projected.x / projected.w) * width) / 2)
      const y = Math.floor(((1 + projected.y / projected.w) * height) / 2)
      if (projected.w < 0 || x < 0 || x >= width || y < 0 || y >= height) return NaN
      return distance(view, x, y) - projected.w
    }
    const near = (side: number, up: number) => Math.abs(offset(side, up)) < 0.18
    if (![-0.11, 0, 0.11].every((side) => offset(side, 0.3) > 0.14)) return
    // A folded sleeve in profile can have the outline and elevation
    // of a seated head. Check for another continuous surface just above
    // it, allowing for a small lateral displacement and depth difference.
    if (sector?.headroom && c.y < 1.38) {
      for (const side of [-0.18, -0.12, -0.06, 0, 0.06, 0.12, 0.18]) {
        if ([0.33, 0.41, 0.49].filter((up) => Math.abs(offset(side, up)) < 0.345).length >= 2)
          return
      }
    }
    for (const up of [-0.05, 0, 0.07])
      if (!(offset(-0.165, up) > 0.14 && offset(0.165, up) > 0.14)) return
    // A railing post can have a cap the size of a head. Test for a
    // continuous smooth patch, a neck, and a broader trunk on both sides.
    for (const side of [-0.04, 0, 0.04])
      for (const up of [-0.04, 0.04]) if (!(Math.abs(offset(side, up)) < 0.108)) return
    if (![0.065, -0.085, -0.165, -0.26].every((up) => near(0, up))) return
    if (!near(-0.112, -0.27) && !near(0.112, -0.27)) return
    const score =
      Math.abs(w - 0.17) +
      0.23 * error +
      0.008 * d +
      0.34 * Math.min(Math.abs(c.y - 1.57), Math.abs(c.y - 1.15))
    patches.push({ point: { x: c.x, y: c.y, z: c.z }, score, bearing })
  }
  const spans = scan(view)
  for (let i = 0; i < spans.length; i += 3) check(spans[i], spans[i + 1], spans[i + 2])
  patches.sort((a, b) => a.score - b.score)
  // Several rows can describe the same contour. Only compare distinct spots.
  const unique: typeof patches = []
  for (const patch of patches) {
    const { x, z } = patch.point
    if (!unique.some(({ point }) => Math.hypot(x - point.x, z - point.z) < 0.36)) unique.push(patch)
  }
  return unique
}

export function silhouette(view: Surface, sector: Search, motion?: SpeechMotion): XYZ | undefined {
  const unique = contours(view, sector)
  if (!motion || sector.heard === undefined || unique.length < 2) return unique[0]?.point
  return motion.choose(sector.heard, unique)
}
