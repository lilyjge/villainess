// Small, detached depth contours in a single private view. No mesh ids,
// motion vectors or matching against a catalogue of things in the room.
import { Vector3 } from 'three'
import { depthAt, type Surface } from './flow.ts'

export type Patch = {
  center: Vector3
  radius: number
  pixels: number
  fill: number
  isolated: boolean
}
export type Field = { tick: number; eye: Vector3; patches: Patch[]; view: Surface }

// Reuse one raster across observers. The returned patches own their
// measurements, never a reference to the raster or the source image.
let ranges = new Float32Array(0)
let stack = new Int32Array(0)

export function nearby(view: Surface): Field {
  const { width, height, inverse, tick, near, far } = view
  const step = Math.max(1, Math.round(height / 124))
  const nx = Math.floor(width / step),
    ny = Math.floor(height / step)
  const n = nx * ny
  if (ranges.length < n) {
    ranges = new Float32Array(n)
    stack = new Int32Array(n)
  }
  const m = inverse.elements
  const eye = new Vector3(m[8], m[9], m[10]).divideScalar(m[11])
  const sx = (view.sample?.x ?? 0.5) + Math.floor(step / 2)
  const sy = (view.sample?.y ?? 0.5) + Math.floor(step / 2)
  const point = (x: number, y: number, d: number) =>
    new Vector3(
      (2 * (x * step + sx)) / width - 1,
      (2 * (y * step + sy)) / height - 1,
      (far + near - (2 * far * near) / d) / (far - near),
    ).applyMatrix4(inverse)
  const reach = 3.8
  let k = 0
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const z = depthAt(view, x * step + Math.floor(step / 2), y * step + Math.floor(step / 2))
      const d = (near * far) / (far - z * (far - near))
      ranges[k++] = d > 0.13 && d < reach ? d : 0
    }
  // Negative samples are queued. Zeros are already visited or out of
  // range. A foreground edge must be separated in depth from the wall.
  const patches: Patch[] = []
  const directions = [-1, 1, -nx, nx]
  for (let start = 0; start < n; start++) {
    if (ranges[start] <= 0) continue
    let head = 0,
      tail = 1,
      sx = 0,
      sy = 0,
      sz = 0,
      left = nx,
      bottom = ny,
      right = 0,
      top = 0
    stack[0] = start
    ranges[start] *= -1
    while (head < tail) {
      const i = stack[head++]
      const y = Math.floor(i / nx),
        x = i - y * nx
      const d = -ranges[i]
      sx += x
      sy += y
      sz += d
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
      const slack = 0.027 + d * 0.039
      for (let a = 0; a < 4; a++) {
        if ((a === 0 && !x) || (a === 1 && x === nx - 1)) continue
        const j = i + directions[a]
        if (j < 0 || j >= n || ranges[j] <= 0 || Math.abs(ranges[j] - d) > slack) continue
        stack[tail++] = j
        ranges[j] *= -1
      }
    }
    if (tail < 6 || !left || !bottom || right === nx - 1 || top === ny - 1) continue
    if (tail < 0.16 * (right - left + 1) * (top - bottom + 1)) continue
    const d = sz / tail
    const radius =
      0.5 * point(left - 0.5, bottom - 0.5, d).distanceTo(point(right + 0.5, top + 0.5, d))
    if (radius < 0.013 || radius > 0.31) continue
    const center = point(sx / tail, sy / tail, d)
    // Test a narrow halo just outside the detected edges against
    // the *original* depths (including other foreground contours).
    let clear = 0
    const separate = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= nx || y >= ny) return
      const z = depthAt(view, x * step + Math.floor(step / 2), y * step + Math.floor(step / 2))
      if ((near * far) / (far - z * (far - near)) > d + 0.12) clear++
    }
    for (let j = 0; j < 5; j++) {
      const x = Math.round(left + ((right - left) * j) / 4)
      const y = Math.round(bottom + ((top - bottom) * j) / 4)
      separate(x, bottom - 2)
      separate(x, top + 2)
      separate(left - 2, y)
      separate(right + 2, y)
    }
    patches.push({
      center,
      radius,
      pixels: tail / (nx * ny),
      fill: tail / ((right - left + 1) * (top - bottom + 1)),
      isolated: clear >= 18,
    })
  }
  return { tick, eye, patches, view }
}
