// A few retinal samples, taken once from a person's own picture. Later
// recognition gets no world coordinates, geometry, IDs or perfect depth.
import { fieldSize, range, type Field } from './pursuit.ts'
import type { UV } from './projection.ts'
const { width: w, height: h, focal } = fieldSize
const offsets = [
  -36, -32, -29, -26, -23, -19, -15, -11, -7, -4, -2, 0, 2, 4, 7, 11, 15, 19, 23, 26, 29, 32, 36,
]
const sites = offsets.flatMap((y) =>
  offsets.map((x) => ({ x, y, weight: Math.abs(x) + Math.abs(y) <= 4 ? 3 : 1 })),
)
const size = sites.length * 4
export type Cue = { u: number; v: number; metres: number; patch: number[] }

export function validCue(c: Cue) {
  return (
    !!c &&
    [c.u, c.v, c.metres].every(Number.isFinite) &&
    c.u >= 0 &&
    c.v >= 0 &&
    c.u <= 1 &&
    c.v <= 1 &&
    c.metres >= 0.1 &&
    c.metres <= 54 &&
    Array.isArray(c.patch) &&
    c.patch.length === size &&
    c.patch[(size - 4) / 2 + 3] === 128 &&
    Array.from(c.patch).every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
    Object.keys(c).length === 4
  )
}
const pixel = ([u, v]: UV) => [
  Math.min(w - 1, Math.floor(u * w)),
  h - 1 - Math.min(h - 1, Math.floor(v * h)),
]
const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h
// A depth difference is measured relative to the centre, in 2mm
// increments. Zero marks an unsampled location at the edge of the view.
function relief(f: Field, i: number, d: number) {
  return Math.max(1, Math.min(255, 128 + Math.round((range(f, i) - d) * 500)))
}
export function remember(f: Field, uv: UV): Cue | undefined {
  if (!uv.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) return
  const [x, y] = pixel(uv)
  const d = range(f, x + w * y)
  if (d < 0.1 || d >= f.far - 0.05) return
  const patch: number[] = []
  const k0 = 3 * (x + y * w)
  const center = Array.from(f.rgb.subarray(k0, k0 + 3))
  // Keep a narrow sample across edges. Extend along the same surface
  // so a small repeating detail is less likely to lead the eye astray.
  for (const site of sites) {
    const u = x + site.x,
      v = y + site.y
    if (
      !inside(u, v) ||
      (Math.max(Math.abs(site.x), Math.abs(site.y)) > 12 &&
        (Math.abs(range(f, u + w * v) - d) > 0.075 || color(f, (u + w * v) * 3, center, 0) > 48))
    ) {
      patch.push(0, 0, 0, 0)
      continue
    }
    const i = u + w * v,
      k = 3 * i
    patch.push(f.rgb[k], f.rgb[k + 1], f.rgb[k + 2], relief(f, i, d))
  }
  return { u: uv[0], v: uv[1], metres: Math.round(d * 1000) / 1000, patch }
}
function color(f: Field, k: number, p: number[], j: number) {
  return (
    (Math.abs(f.rgb[k] - p[j]) +
      Math.abs(f.rgb[k + 1] - p[j + 1]) +
      Math.abs(f.rgb[k + 2] - p[j + 2])) /
    3
  )
}

// Match appearance AND relief, allowing for small changes of range and
// framing. On a plain surface the bias towards the old retinal direction
// matters more. An unseen surface cannot be selected through an occluder.
export function recognize(f: Field, c: Cue): UV | undefined {
  const [x, y] = pixel([c.u, c.v])
  const span = Math.round(Math.min(56, 9 + (0.24 * focal) / c.metres))
  const selected = sites.map((site, i) => ({ ...site, j: i * 4 })).filter(({ j }) => c.patch[j + 3])
  const mass = selected.reduce((sum, s) => sum + s.weight, 0)
  if (!mass) return
  // Search outward. Bound the total loss of each alternative with the
  // best match so far, especially on large untextured surfaces.
  let best = 26,
    aim: UV | undefined
  const zig = (i: number) => (i % 2 === 1 ? (i + 1) / 2 : -i / 2)
  for (let row = 0; row <= 2 * span; row++)
    for (let col = 0; col <= 2 * span; col++) {
      const u = x + zig(col),
        v = y + zig(row)
      if (!inside(u, v)) continue
      const i = u + v * w,
        d = range(f, i)
      if (d < 0.1 || d >= f.far - 0.05 || Math.abs(d - c.metres) > 0.18 + 0.045 * c.metres) continue
      const center = color(f, 3 * i, c.patch, (size - 4) / 2)
      if (center > 49) continue
      const scale = c.metres / d
      const initial = 0.13 * center + 0.06 * Math.hypot(u - x, v - y) + 19 * Math.abs(c.metres - d)
      const limit = mass * (best - initial)
      if (limit <= 0) continue
      let loss = 0
      for (let s = 0; s < selected.length && loss < limit; s++) {
        const { x: dx, y: dy, weight, j } = selected[s]
        const a = u + Math.round(dx * scale),
          b = v + Math.round(dy * scale)
        if (!inside(a, b)) {
          loss += 65 * weight
          continue
        }
        const k = a + w * b
        const rgb = color(f, 3 * k, c.patch, j)
        const shape = Math.abs(c.patch[j + 3] - relief(f, k, d))
        loss += weight * (Math.min(65, rgb) + Math.min(53, shape * 1.6))
      }
      const score = loss / mass + initial
      if (score < best) {
        best = score
        aim = [(u + 0.5) / w, 1 - (v + 0.5) / h]
      }
    }
  return aim
}
