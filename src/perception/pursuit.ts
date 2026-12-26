import { Vector3, Vector4, type Matrix4 } from 'three'
import { depthAt, type Surface } from './flow.ts'
import type { UV } from './projection.ts'
import { hz } from '../world/types.ts'

// A short visual trace at half the normal exposure size. The camera's
// transform compensates for the observer's own head and body movement.
// Every measured range comes from one of this eye's visible pixels.
const w = 224,
  h = 140,
  windowTicks = 6 * hz
type Field = {
  frame: number
  tick: number
  rgb: Uint8Array
  depth: Float32Array
  inverse: Matrix4
  near: number
  far: number
}
export function field(frame: number, view: Surface, pixels: Uint8Array): Field {
  const scale = view.width / w
  if (
    ![2, 4].includes(scale) ||
    view.height !== h * scale ||
    pixels.length !== view.width * view.height * 4
  )
    throw Error('Invalid tracking view')
  const rgb = new Uint8Array(w * h * 3),
    depth = new Float32Array(w * h)
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const i = (y * view.width + x) * scale * 4,
        d = (scale - 1) * 4
      for (let j = 0; j < 3; j++) {
        const a = i + j,
          b = a + d * view.width
        rgb[3 * k + j] = (pixels[a] + pixels[a + d] + pixels[b] + pixels[b + d] + 2) >> 2
      }
      depth[k] = depthAt(view, x * scale + scale / 2, y * scale + scale / 2)
    }
  const { near, far, inverse, tick } = view
  return { frame, tick, rgb, depth, inverse, near, far }
}

function range(f: Field, i: number) {
  return (f.near * f.far) / (f.far - f.depth[i] * (f.far - f.near))
}
function point(f: Field, x: number, y: number) {
  return new Vector3(
    ((x + 0.5) * 2) / w - 1,
    ((y + 0.5) * 2) / h - 1,
    2 * f.depth[x + w * y] - 1,
  ).applyMatrix4(f.inverse)
}
const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h
type Sample = { dx: number; dy: number; r: number; g: number; b: number }
function patch(f: Field, x: number, y: number) {
  const k = x + w * y
  const samples: Sample[] = []
  const d = range(f, k)
  let contrast = 0
  for (let dy = -6; dy <= 6; dy += 2)
    for (let dx = -6; dx <= 6; dx += 2) {
      if (!inside(x + dx, y + dy)) continue
      const i = k + dx + w * dy
      if (Math.abs(range(f, i) - d) > 0.18) {
        contrast += 50
        continue
      }
      const [r, g, b] = [f.rgb[3 * i], f.rgb[3 * i + 1], f.rgb[3 * i + 2]]
      contrast +=
        (Math.abs(r - f.rgb[3 * k]) +
          Math.abs(g - f.rgb[3 * k + 1]) +
          Math.abs(b - f.rgb[3 * k + 2])) /
        3
      samples.push({ dx, dy, r, g, b })
    }
  if (samples.length < 5 || contrast < 270 || d >= f.far - 0.05 || d < 0.14) return
  return { samples, d }
}
type Patch = NonNullable<ReturnType<typeof patch>>
function difference(f: Field, x: number, y: number, p: Patch, scale: number) {
  let total = 0
  for (const { dx, dy, r, g, b } of p.samples) {
    const u = x + Math.round(dx * scale),
      v = y + Math.round(dy * scale)
    const k = 3 * (u + w * v)
    total += inside(u, v)
      ? Math.min(
          60,
          (Math.abs(f.rgb[k] - r) + Math.abs(f.rgb[k + 1] - g) + Math.abs(f.rgb[k + 2] - b)) / 3,
        )
      : 60
  }
  return total / p.samples.length
}
type Focus = {
  template: Patch
  last: Patch
  position: Vector3
  velocity: Vector3
  tick: number
  until: number
}
function match(t: Focus, f: Field) {
  const elapsed = f.tick - t.tick
  if (elapsed <= 0 || elapsed > 12) return
  const expected = t.position.clone().addScaledVector(t.velocity, elapsed)
  const pixel = new Vector4(expected.x, expected.y, expected.z, 1).applyMatrix4(
    f.inverse.clone().invert(),
  )
  if (pixel.w <= 0) return
  const u = ((1 + pixel.x / pixel.w) * w) / 2 - 0.5,
    v = ((1 + pixel.y / pixel.w) * h) / 2 - 0.5
  if (!inside(u, v)) return
  // Search a small neighbourhood around a constant-velocity prediction.
  const radius = Math.min(44, Math.ceil(4 + (4 * elapsed) / Math.max(0.4, pixel.w)))
  const gate = 0.09 + 0.025 * elapsed
  let best = 28,
    bx = -1,
    by = -1
  for (let y = Math.max(0, Math.ceil(v - radius)); y <= Math.min(h - 1, v + radius); y++)
    for (let x = Math.max(0, Math.ceil(u - radius)); x <= Math.min(w - 1, u + radius); x++) {
      const dr = Math.abs(range(f, x + w * y) - pixel.w)
      const ds = Math.hypot(x - u, y - v)
      if (dr > gate || ds > radius) continue
      const a = difference(f, x, y, t.template, t.template.d / pixel.w)
      if (a > 38) continue
      const b = difference(f, x, y, t.last, t.last.d / pixel.w)
      const score = 0.6 * a + 0.4 * b + (5 * ds) / radius + (6 * dr) / gate
      if (score < best && point(f, x, y).distanceTo(t.position) <= 0.04 * elapsed) {
        best = score
        bx = x
        by = y
      }
    }
  if (bx < 0) return
  const next = point(f, bx, by)
  const speed = next
    .clone()
    .sub(t.position)
    .multiplyScalar(1 / elapsed)
  return {
    ...t,
    position: next,
    tick: f.tick,
    velocity: t.velocity.clone().lerp(speed, 0.68),
    last: patch(f, bx, by) ?? t.last,
  }
}

export class Pursuit {
  private trace: Field[] = []
  private focus?: Focus
  status?: 'following' | 'lost' | 'finished'
  get active() {
    return !!this.focus
  }
  see(f: Field, pending: boolean) {
    // When no decision is pending, only the newest picture can become
    // a target. The ongoing pursuit already carries its two patches.
    if (!pending) this.trace.length = 0
    this.trace.push(f)
    while (f.tick - this.trace[0].tick > windowTicks) this.trace.shift()
  }
  // A reply can be late. Start at its leased picture and require an
  // unbroken visual match up to the latest exposure. Never reacquire by id.
  follow(frame: number, uv: UV, now: number) {
    if (
      !Array.isArray(uv) ||
      uv.length !== 2 ||
      !uv.every((t) => Number.isFinite(t) && t >= 0 && t <= 1)
    )
      return
    const i = this.trace.findIndex((f) => f.frame === frame)
    if (i < 0) return
    const f = this.trace[i]
    const x = Math.min(w - 1, Math.floor(uv[0] * w)),
      y = h - 1 - Math.min(h - 1, Math.floor(uv[1] * h))
    const template = patch(f, x, y)
    if (!template) return
    let focus: Focus = {
      template,
      last: template,
      position: point(f, x, y),
      velocity: new Vector3(),
      tick: f.tick,
      until: now + 6 * hz,
    }
    for (const view of this.trace.slice(i + 1)) {
      const next = match(focus, view)
      if (!next) return
      focus = next
    }
    if (now < focus.tick || now - focus.tick >= 10) return
    this.focus = focus
    this.status = 'following'
    return this.target(focus, now)
  }
  stop(lost = false) {
    this.focus = undefined
    this.status = lost ? 'lost' : 'finished'
  }
  advance() {
    const view = this.trace.at(-1)
    if (!view || !this.focus) return
    const next = view.tick < this.focus.until ? match(this.focus, view) : undefined
    if (!next) return this.stop(view.tick < this.focus.until)
    this.focus = next
    return this.target(next, view.tick)
  }
  private target(t: Focus, now: number) {
    const { x, y, z } = t.position.clone().addScaledVector(t.velocity, now - t.tick)
    return {
      target: { x, y, z },
      ticks: Math.min(t.until - now, t.tick + 10 - now),
      velocity: { x: t.velocity.x, y: t.velocity.y, z: t.velocity.z },
    }
  }
}
