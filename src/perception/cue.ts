// A few retinal samples, taken once from a person's own picture. Later
// recognition gets no world coordinates, geometry, IDs or perfect depth.
import { fieldSize, range, type Field } from './pursuit.ts'
import type { UV } from './projection.ts'
const { width: w, height: h, focal } = fieldSize
const offsets = [
  -54, -49, -44, -40, -37, -34, -31, -28, -25, -22, -19, -15, -11, -7, -4, -2, 0, 2, 4, 7, 11, 15,
  19, 22, 25, 28, 31, 34, 37, 40, 44, 49, 54,
]
const sites = offsets.flatMap((y) =>
  offsets.map((x) => ({ x, y, weight: Math.abs(x) + Math.abs(y) <= 4 ? 3 : 1 })),
)
const size = sites.length * 4
export type Cue = { u: number; v: number; metres: number; patch: number[]; edges: number[] }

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
    Array.isArray(c.edges) &&
    c.edges.length === 4 &&
    Array.from(c.edges).every((n) => Number.isInteger(n) && n >= 0 && n <= extent) &&
    Object.keys(c).length === 5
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
const extent = 64
// Compare the span of the visible surface around the sample. Changes in
// lighting can move a colour boundary without moving a depth edge.
function edge(f: Field, x: number, y: number, index: number, d: number) {
  const dx = [1, -1, 0, 0][index],
    dy = [0, 0, 1, -1][index]
  let prior = d
  for (let n = 1; n <= extent; n++) {
    x += dx
    y += dy
    if (!inside(x, y)) break
    const here = range(f, x + w * y)
    if (Math.abs(here - prior) > Math.max(0.012, 0.023 * d)) return n
    prior = here
  }
  return 0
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
  return {
    u: uv[0],
    v: uv[1],
    metres: Math.round(d * 1000) / 1000,
    patch,
    edges: [0, 1, 2, 3].map((i) => edge(f, x, y, i, d)),
  }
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
  const plain =
    c.edges.every((edge) => !edge || edge > 16) &&
    sites.every(({ x, y }, i) => {
      if (Math.max(Math.abs(x), Math.abs(y)) > 7 || !c.patch[i * 4 + 3]) return true
      const k = (size - 4) / 2
      return (
        Math.abs(c.patch[i * 4] - c.patch[k]) +
          Math.abs(c.patch[i * 4 + 1] - c.patch[k + 1]) +
          Math.abs(c.patch[i * 4 + 2] - c.patch[k + 2]) <
        64
      )
    })
  const selected = sites
    .map((site, i) => ({ ...site, j: i * 4 }))
    .filter(({ j, x, y }) => c.patch[j + 3] && (!plain || Math.max(Math.abs(x), Math.abs(y)) <= 7))
  const mass = selected.reduce((sum, s) => sum + s.weight, 0)
  if (!mass) return
  // Search outward. Bound the total loss of each alternative with the
  // best match so far, especially on large untextured surfaces.
  const horizontal = !!(c.edges[0] && c.edges[1])
  const vertical = !!(c.edges[2] && c.edges[3])
  let best = 29,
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
      const drift = plain
        ? 1.35 * Math.hypot(u - x, v - y)
        : Math.abs(u - x) * (c.edges[0] || c.edges[1] ? 0.035 : 0.68) +
          Math.abs(v - y) * (c.edges[2] || c.edges[3] ? 0.035 : 0.68)
      let initial = 0.13 * center + drift + 19 * Math.abs(c.metres - d)
      if (initial >= best) continue
      const outline = horizontal && vertical
      for (let ray = 0; ray < 4; ray++) {
        if (plain || !(ray < 2 ? horizontal : vertical)) continue
        const span = edge(f, u, v, ray, d)
        initial += span
          ? Math.min(11, 0.88 * Math.max(0, Math.abs(span - c.edges[ray] * scale) - 1))
          : 11
      }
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
        loss += weight * (Math.min(outline ? 36 : 65, rgb) + Math.min(53, shape * 1.6))
      }
      const score = loss / mass + initial
      if (score < best) {
        best = score
        aim = [(u + 0.5) / w, 1 - (v + 0.5) / h]
      }
    }
  return aim
}
