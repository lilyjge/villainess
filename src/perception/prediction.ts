import { Vector4 } from 'three'
import { depthAt, type Surface } from './flow.ts'

// A moving eye can reveal the far side of a post without the post
// changing at all. Reproject the newly visible patch into the earlier eye.
// It is evidence of independent movement only where that point should
// have been in front of everything seen there. Reverse the test to find
// patches which should still be visible. Neither view supplies object IDs.
function mismatch(view: Surface, other: Surface, ignoreWithin: number) {
  const to = other.inverse.clone().invert().multiply(view.inverse)
  // Fixed angular density across both detail levels of the eye.
  const radius = 8,
    w = 56,
    h = 35
  const cols = new Uint8Array(w)
  const ring = new Uint8Array(radius * w)
  const p = new Vector4()
  const sx = view.sample?.x ?? 0.5,
    sy = view.sample?.y ?? 0.5
  const cutoff = (s: Surface) =>
    (s.far * (ignoreWithin - s.near)) / (ignoreWithin * (s.far - s.near))
  const near = cutoff(view),
    nearOther = cutoff(other)
  let peak = 0
  for (let y = 0; y < h; y++) {
    const j = Math.floor(((y + 0.5) * view.height) / h)
    const row = (y % radius) * w
    let sum = 0
    for (let x = 0; x < w; x++) {
      const i = Math.floor(((x + 0.5) * view.width) / w)
      const d = depthAt(view, i, j)
      cols[x] -= ring[row + x]
      ring[row + x] = 0
      if (d > near && d < 1) {
        p.set(
          (2 * (i + sx)) / view.width - 1,
          (2 * (j + sy)) / view.height - 1,
          2 * d - 1,
          1,
        ).applyMatrix4(to)
        const a = Math.floor((p.x / p.w + 1) * 0.5 * other.width)
        const b = Math.floor((p.y / p.w + 1) * 0.5 * other.height)
        const predicted = (p.z / p.w + 1) * 0.5
        // Entering the edge, being hidden, or landing on an uncertain
        // silhouette is insufficient. Check one pixel around the old ray.
        if (
          p.w > 0 &&
          a >= 1 &&
          b >= 1 &&
          a + 1 < other.width &&
          b + 1 < other.height &&
          predicted > nearOther
        ) {
          const limit = predicted + 0.04 * (1 - predicted) + 0.00002
          if (
            depthAt(other, a, b) > limit &&
            depthAt(other, a - 1, b) > limit &&
            depthAt(other, a + 1, b) > limit &&
            depthAt(other, a, b - 1) > limit &&
            depthAt(other, a, b + 1) > limit
          ) {
            ring[row + x] = 1
            cols[x]++
          }
        }
      }
      sum += cols[x] - (x < radius ? 0 : cols[x - radius])
      if (sum > peak) peak = sum
    }
  }
  return peak / (w * h)
}
export function predictMovement(previous: Surface, current: Surface, near = 0) {
  const distance = Math.max(0.76, near)
  return {
    unexpected: mismatch(current, previous, distance),
    lost: mismatch(previous, current, distance),
  }
}
