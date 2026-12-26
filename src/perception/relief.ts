import { Vector4 } from 'three'
import { distance } from './orient.ts'
import type { Surface } from './flow.ts'
import type { XYZ } from '../world/types.ts'

// Align a small grid to a single visible contour. Keep it in the
// observer's optical memory for a short comparison during a steady look.
export type Landmark = { point: XYZ; bearing: number }
const pitch = 0.007
export const width = 27
export const height = 37
export function appearance(view: Surface, light: Uint8Array, mark: Landmark) {
  const { point, bearing } = mark,
    project = view.inverse.clone().invert()
  const acrossX = Math.cos(bearing),
    acrossZ = -Math.sin(bearing),
    p = new Vector4()
  const shade = new Float32Array(width * height).fill(NaN)
  const depth = new Float32Array(width * height).fill(NaN)
  let valid = 0
  for (let y = 0, k = 0; y < height; y++)
    for (let x = 0; x < width; x++, k++) {
      const side = (x - 13) * pitch,
        up = (y - 18) * pitch
      p.set(point.x + side * acrossX, point.y + up, point.z + side * acrossZ, 1).applyMatrix4(
        project,
      )
      const u = ((1 + p.x / p.w) * view.width) / 2 - 0.5,
        v = ((1 + p.y / p.w) * view.height) / 2 - 0.5
      if (p.w < 0.73 || p.w > 3.9 || u < 0 || u >= view.width - 1 || v < 0 || v >= view.height - 1)
        continue
      const z = distance(view, Math.round(u), Math.round(v)) - p.w
      if (Math.abs(z) > 0.135) continue
      const a = u % 1,
        b = v % 1,
        i = Math.floor(u) + view.width * Math.floor(v),
        j = i + view.width
      shade[k] =
        (1 - b) * ((1 - a) * light[i] + a * light[i + 1]) +
        b * ((1 - a) * light[j] + a * light[j + 1])
      depth[k] = z
      valid++
    }
  if (valid < 460) return
  // A small raised central ridge with surfaces to either side makes
  // the front of a face more plausible than a flat post or the back of
  // a head. Backlighting and occlusion can still fool this heuristic.
  let relief = 0
  for (let y = 10; y <= 22; y++) {
    const i = y * width + 13
    const middle = Math.min(depth[i - 1], depth[i], depth[i + 1])
    if (Math.min(depth[i - 6], depth[i + 6]) - middle > 0.0105) relief++
  }
  return { shade, depth, relief, tick: view.tick }
}
