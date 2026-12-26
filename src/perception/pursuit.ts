import { Vector3, Vector4, type Matrix4 } from 'three'
import type { Point } from '../core/plan.ts'
import { depthAt, type Surface } from './flow.ts'
import type { UV } from './projection.ts'
import { contactTick, hz, type XYZ } from '../world/types.ts'

// A short visual trace at half the normal exposure size. The camera's
// transform compensates for the observer's own head and body movement.
// Every measured range comes from one of this eye's visible pixels.
const w = 224,
  h = 140,
  // The two sensor resolutions have the same vertical field of view.
  focal = h / (2 * Math.tan((57 * Math.PI) / 360)),
  windowTicks = 6 * hz
export const fieldSize = { width: w, height: h, focal } as const
export type Field = {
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
    ![2, 4, 6, 8].includes(scale) ||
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

export function range(f: Field, i: number) {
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
function patch(f: Field, x: number, y: number, spacing = 2) {
  const k = x + w * y
  const samples: Sample[] = []
  const d = range(f, k)
  let contrast = 0
  const radius = spacing * 3
  for (let dy = -radius; dy <= radius; dy += spacing)
    for (let dx = -radius; dx <= radius; dx += spacing) {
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
// A grip needs the local edge as well as the surrounding pattern. Near
// a uniform centre, a narrow grid alone can slide freely along the edge.
// Both scales refer to the same visible centre in the same exposure.
function gripPatch(f: Field, x: number, y: number) {
  const fine = patch(f, x, y)
  const step = Math.min(10, Math.max(3, Math.round((0.036 * focal) / range(f, x + w * y))))
  const wide = patch(f, x, y, step)
  if (!fine || !wide) return fine ?? wide
  // With little contrast along either axis the densely sampled centre
  // can outvote a clear edge. Use the wider grid alone in that case.
  const center = fine.samples.find((p) => !p.dx && !p.dy)!
  const varied = (axis: 'dx' | 'dy') =>
    wide.samples.some(
      (p) =>
        p[axis] === 0 &&
        Math.max(Math.abs(p.dx), Math.abs(p.dy)) <= 2 * step &&
        Math.abs(p.r - center.r) + Math.abs(p.g - center.g) + Math.abs(p.b - center.b) > 108,
    )
  if (!varied('dx') || !varied('dy')) return wide
  return { samples: [...fine.samples, ...wide.samples], d: fine.d }
}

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
type Feature = {
  template: Patch
  last: Patch
  position: Vector3
  velocity: Vector3
  tick: number
}
type Focus = {
  primary: Feature
  neighbours: Feature[]
  until: number
  walking: boolean
  grip?: Vector3
}
function feature(f: Field, x: number, y: number, template: Patch): Feature {
  return {
    template,
    last: template,
    position: point(f, x, y),
    velocity: new Vector3(),
    tick: f.tick,
  }
}

// The original exposure alone can supply landmarks. Keep a few patches
// connected to the chosen one by an uninterrupted visible depth surface.
// They can survive a fold rotating out of view without searching afresh.
function nearby(f: Field, x: number, y: number, primary: Feature) {
  const d = primary.template.d
  const result: Feature[] = []
  for (const [dx, dy] of [
    [0, -0.22],
    [0, 0.22],
    [0, -0.34],
    [0, 0.34],
    [-0.12, -0.12],
    [0.12, 0.12],
    [0.12, -0.12],
    [-0.12, 0.12],
  ]) {
    const u = Math.round((dx * focal) / d),
      v = Math.round((dy * focal) / d)
    const n = Math.max(Math.abs(u), Math.abs(v))
    if (n < 2 || !inside(x + u, y + v)) continue
    let previous = d
    let sameLayer = true
    for (let i = 1; i <= n; i++) {
      const z = range(f, x + Math.round((u * i) / n) + w * (y + Math.round((v * i) / n)))
      if (Math.abs(previous - z) > 0.1 || Math.abs(d - z) > 0.22) {
        sameLayer = false
        break
      }
      previous = z
    }
    if (!sameLayer) continue
    const template = patch(f, x + u, y + v)
    if (!template) continue
    const landmark = feature(f, x + u, y + v, template)
    if (result.every((other) => other.position.distanceTo(landmark.position) > 0.08))
      result.push(landmark)
    if (result.length === 4) break
  }
  return result
}

function match(t: Feature, f: Field, walking: boolean, fine = false) {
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
  // Where the predicted point is already behind a nearer surface,
  // do not follow a distant lookalike past that occluder.
  if (fine || walking) {
    const x = Math.round(u),
      y = Math.round(v)
    if (!inside(x, y) || range(f, x + w * y) < pixel.w - (fine ? 0.045 : gate)) return
  }
  const first = fine ? t.template.samples.find((v) => v.dx === 0 && v.dy === 0) : undefined
  // On approach, a small area of the first view can now fill most
  // of the search window. Folds and visible surfaces change. Compare
  // more strongly with the last confirmed sample, retaining the first
  // as an anchor. Neither the search radius nor the depth gate expands.
  const scale = t.template.d / pixel.w
  const close = walking ? Math.max(0, Math.min(1, (scale - 1.75) / 1.5)) : 0
  let best = 28,
    bx = -1,
    by = -1
  for (let y = Math.max(0, Math.ceil(v - radius)); y <= Math.min(h - 1, v + radius); y++)
    for (let x = Math.max(0, Math.ceil(u - radius)); x <= Math.min(w - 1, u + radius); x++) {
      const dr = Math.abs(range(f, x + w * y) - pixel.w)
      const ds = Math.hypot(x - u, y - v)
      if (dr > gate || ds > radius) continue
      const u0 = 3 * (x + w * y)
      const colour = first
        ? (Math.abs(f.rgb[u0] - first.r) +
            Math.abs(f.rgb[u0 + 1] - first.g) +
            Math.abs(f.rgb[u0 + 2] - first.b)) /
          3
        : 0
      if (colour > 28) continue
      const a = difference(f, x, y, t.template, scale)
      if (a > 38 + close * 11) continue
      const b = difference(f, x, y, t.last, t.last.d / pixel.w)
      let score =
        (0.6 - close * 0.3) * a + (0.4 + close * 0.3) * b + (5 * ds) / radius + (6 * dr) / gate
      if (score >= best) continue
      const at = point(f, x, y)
      // When pacing movement on foot, prefer similar heights. Otherwise
      // a repeating colour can pull the eye down a plain moving surface.
      if (fine) score += colour * 0.39 + 27 * at.distanceTo(t.position)
      if (walking) score += 60 * Math.max(0, Math.abs(at.y - t.position.y) - 0.03)
      if (score < best && at.distanceTo(t.position) <= 0.04 * elapsed) {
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
    last: (fine ? gripPatch(f, bx, by) : patch(f, bx, by)) ?? t.last,
  }
}

function track(t: Focus, view: Field): Focus | undefined {
  const primary = match(t.primary, view, t.walking, !!t.grip)
  const neighbours = t.neighbours
    .map((before) => {
      const current = match(before, view, true)
      if (!current) return
      const change = current.position.clone().sub(before.position)
      return { current, change }
    })
    .filter((p) => p !== undefined)
  if (primary) return { ...t, primary, neighbours: neighbours.map((n) => n.current) }
  // If the selected patch itself vanishes, require two tracks that
  // agree on the local movement. Never add a new feature to the set.
  const origin = t.primary.position
  const viable = neighbours.filter(
    (a) =>
      a.current.position.distanceTo(origin) <= 0.4 &&
      neighbours.some(
        (b) =>
          b !== a &&
          a.change.distanceTo(b.change) < 0.18 &&
          a.current.position.distanceTo(b.current.position) > 0.06,
      ),
  )
  viable.sort(
    (a, b) =>
      a.current.position.distanceToSquared(origin) - b.current.position.distanceToSquared(origin),
  )
  if (!viable.length) return
  return { ...t, primary: viable[0].current, neighbours: viable.slice(1).map((n) => n.current) }
}

export class Pursuit {
  private trace: Field[] = []
  private focus?: Focus
  status?: 'following' | 'lost' | 'finished'
  // Visible corridor in the latest view. A short unobserved step can
  // still be blocked physically. No ray is cast beyond these pixels.
  room(from: Point, to: Point) {
    const f = this.trace.at(-1)
    if (!f) return false
    const dx = to.x - from.x,
      dz = to.z - from.z,
      d2 = dx * dx + dz * dz
    if (d2 < 0.01) return false
    let votes = 0
    for (let y = 1; y < h; y += 4)
      for (let x = 1; x < w; x += 4) {
        const q = point(f, x, y)
        if (q.y < 0.075 || q.y > 1.74) continue
        const u = q.x - from.x,
          v = q.z - from.z
        const t = (u * dx + v * dz) / d2
        if (t < 0.15 || t > 1.06) continue
        if ((u - dx * t) ** 2 + (v - dz * t) ** 2 < 0.39 ** 2 && ++votes >= 4) return false
      }
    return true
  }
  expired(tick: number) {
    return !!this.focus && tick >= this.focus.until
  }
  get walking() {
    return !!this.focus?.walking
  }
  get reaching() {
    return !!this.focus?.grip
  }
  get active() {
    return !!this.focus
  }
  see(f: Field, pending: boolean) {
    // When no decision is pending, only the newest picture can become
    // a target. The ongoing pursuit already carries its own features.
    if (!pending) this.trace.length = 0
    this.trace.push(f)
    while (f.tick - this.trace[0].tick > windowTicks) this.trace.shift()
  }
  // A reply can be late. Start at its leased picture and require an
  // unbroken visual match up to the latest exposure. Never reacquire by id.
  follow(frame: number, uv: UV, now: number, walking = false) {
    return this.start(frame, uv, now, walking)
  }
  guide(frame: number, uv: UV, now: number, at: XYZ, ticks = contactTick) {
    return this.start(frame, uv, now, false, at, ticks)
  }
  private start(
    frame: number,
    uv: UV,
    now: number,
    walking: boolean,
    at?: XYZ,
    ticks = contactTick,
  ) {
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
    // A broad plain surface may lack enough texture right under the
    // chosen point. Widen the sample grid, never the chosen centre or
    // the allowed depth layer. A featureless wall still cannot be tracked.
    let template = at ? gripPatch(f, x, y) : patch(f, x, y)
    if (walking && !template) {
      const d = range(f, x + w * y)
      for (const stride of [3, 4, 6, 8]) {
        if ((stride * 3 * d) / focal > 0.37) break
        template = patch(f, x, y, stride)
        if (template) break
      }
    }
    if (!template) return
    const primary = feature(f, x, y, template)
    // Preserve the exact offset of the chosen full-resolution point
    // within this coarser sample. Reject a different depth layer.
    const grip = at ? new Vector3(at.x, at.y, at.z).sub(primary.position) : undefined
    if (grip && !(grip.length() <= 0.014)) return
    let focus: Focus = {
      primary,
      neighbours: walking ? nearby(f, x, y, primary) : [],
      grip,
      until: now + (grip ? ticks : (walking ? 12 : 6) * hz),
      walking,
    }
    for (const view of this.trace.slice(i + 1)) {
      const next = track(focus, view)
      if (!next) return
      focus = next
    }
    if (now < focus.primary.tick || now - focus.primary.tick >= 10) return
    this.focus = focus
    this.status = grip ? undefined : 'following'
    return this.target(focus, now)
  }
  stop(lost = false) {
    this.status = this.reaching ? undefined : lost ? 'lost' : 'finished'
    this.focus = undefined
  }
  advance() {
    const view = this.trace.at(-1)
    if (!view || !this.focus) return
    const next = view.tick < this.focus.until ? track(this.focus, view) : undefined
    if (!next) return this.stop(view.tick < this.focus.until)
    this.focus = next
    return this.target(next, view.tick)
  }
  private target({ primary: t, until, grip }: Focus, now: number) {
    const q = t.position.clone().addScaledVector(t.velocity, now - t.tick)
    if (grip) q.add(grip)
    const { x, y, z } = q
    return {
      target: { x, y, z },
      ticks: Math.min(until - now, t.tick + 10 - now),
      velocity: { x: t.velocity.x, y: t.velocity.y, z: t.velocity.z },
    }
  }
}
