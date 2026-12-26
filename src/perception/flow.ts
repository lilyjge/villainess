import { Vector4, type Matrix4 } from 'three'
import type { Sight } from './evidence.ts'

// The two visible depth buffers and the change of viewpoint stay in the
// sensor. No mesh references, world positions or labels reach attention.
export type Surface = {
  tick: number
  width: number
  height: number
  depth: Uint8Array
  sample?: { x: number; y: number }
  inverse: Matrix4
  near: number
  far: number
}

export function depthAt(view: Pick<Surface, 'width' | 'depth'>, x: number, y: number) {
  const { width, depth } = view
  const i = (y * width + x) * 4
  // Inverse of Three's packDepthToRGBA.
  return (depth[i] + (depth[i + 1] + (depth[i + 2] + depth[i + 3] / 255) / 256) / 256) / 256
}

// A deliberate second look may double sampling density. Compare at the
// coarser pitch while retaining *both* original depth fields for aiming.
function luminanceAt(s: Sight, width: number, height: number) {
  const w = Math.ceil(s.width / 8),
    h = Math.ceil(s.height / 8)
  if (s.luma.length !== w * h) return null
  if (w === width && h === height) return s.luma
  if (w !== 2 * width || h !== 2 * height) return null
  const samples = []
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const i = y * w + x
      samples.push((s.luma[i] + s.luma[i + 1] + s.luma[i + w] + s.luma[i + w + 1]) / 4)
    }
  return samples
}

// Compare patches at corresponding visible points rather than at fixed
// screen coordinates. Depth ordering distinguishes a foreground change
// from background newly visible behind something that moved out of the way.
export function flow(
  a: Sight,
  b: Sight,
  previous: Surface,
  current: Surface,
  ignoreWithin = 0,
  mixedDetail = false,
  quietSleeves = false,
) {
  if (
    (a.width !== b.width || a.height !== b.height) &&
    (!mixedDetail || a.width * b.height !== b.width * a.height)
  )
    return null
  const width = Math.ceil(Math.min(a.width, b.width) / 8)
  const height = Math.ceil(Math.min(a.height, b.height) / 8)
  const before = luminanceAt(a, width, height),
    after = luminanceAt(b, width, height)
  if (!before || !after || !width || !height) return null
  const transform = previous.inverse.clone().invert().multiply(current.inverse)
  const p = new Vector4()
  const patches = new Uint16Array((width + 1) * (height + 1))
  // Perspective depth of a plane at the requested distance from the eye.
  // During arm motion ignore nearby mismatches on *either* side of a change.
  const cutoff = ({ near, far }: Surface) =>
    ignoreWithin ? (far * (ignoreWithin - near)) / (ignoreWithin * (far - near)) : 0
  const from = cutoff(previous),
    to = cutoff(current)
  // A resting wrist can drift across the bottom edge with each breath.
  // Leave the rest of the near field available for small hand movements.
  const hands = ({ near, far }: Surface) =>
    quietSleeves ? (far * (0.52 - near)) / (0.52 * (far - near)) : 0
  const cuffNow = hands(current),
    cuffBefore = hands(previous)
  let raw = 0,
    closer = 0,
    revealed = 0,
    edge = 0,
    aligned = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = x + width * y
      const light = after[k]
      if (Math.abs(light - before[k]) > 26) raw++
      // Luma samples and the packed depth buffers both use bottom-up rows.
      const u = (x + 0.5) / width,
        v = (y + 0.5) / height
      const z = depthAt(current, Math.floor(u * b.width), Math.floor(v * b.height))
      if (z <= to || (v < 0.18 && z <= cuffNow)) continue
      p.set(2 * u - 1, 2 * v - 1, 2 * z - 1, 1).applyMatrix4(transform)
      const s = (p.x / p.w + 1) / 2,
        t = (p.y / p.w + 1) / 2
      if (p.w <= 0 || s < 0 || s >= 1 || t < 0 || t >= 1) {
        edge++
        continue
      }
      const i = Math.floor(s * width) + width * Math.floor(t * height)
      if (Math.abs(light - before[i]) <= 26) continue
      aligned++
      const was = depthAt(previous, Math.floor(s * a.width), Math.floor(t * a.height))
      const expected = (p.z / p.w + 1) / 2
      if (was <= from || (t < 0.18 && was <= cuffBefore)) continue
      const tolerance = 0.04 * (1 - Math.min(was, expected)) + 0.00002
      if (expected < was - tolerance) closer++
      if (expected > was + tolerance) revealed++
      if (Math.abs(expected - was) > tolerance) patches[(y + 1) * (width + 1) + x + 1] = 1
    }
  // A local cluster survives even if the rest of a moving scene has
  // scattered mismatches along many small edges.
  let cluster = 0
  const stride = width + 1
  const radius = Math.max(2, Math.round(width / 7))
  for (let y = 1; y <= height; y++) {
    for (let x = 1; x <= width; x++) {
      const k = y * stride + x
      patches[k] += patches[k - 1] + patches[k - stride] - patches[k - stride - 1]
      const dx = Math.min(x, radius),
        dy = Math.min(y, radius) * stride
      cluster = Math.max(
        cluster,
        patches[k] - patches[k - dx] - patches[k - dy] + patches[k - dy - dx],
      )
    }
  }
  const count = after.length
  return {
    raw: raw / count,
    aligned: aligned / count,
    foreground: closer / count,
    revealed: revealed / count,
    edge: edge / count,
    cluster: cluster / count,
  }
}
