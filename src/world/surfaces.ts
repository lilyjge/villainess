// Geometry of moving supports at a simulation tick. No render skeleton,
// camera, transition log or collider cache is needed to restore a pose.
import { scaleOf } from '../core/body.ts'
import { sampleStroke, travel } from '../core/motor.ts'
import { clamp, crosses, ease, segmentDistance, type Point } from '../core/plan.ts'
import { recoveryTime } from './bend.ts'
import { desiredGrip } from './cargo.ts'
import { drivenFoot, limb, standing } from './footing.ts'
import { atGrip, carriedBox, footprint, inFront, resting, top } from './geometry.ts'
import { center, upright } from './orientation.ts'
import { torso } from './posture.ts'
import { lidPose } from './solids.ts'
import type { Body, Box, Chest, Event, Item, Panel, Rotation, State, Touch, XYZ } from './types.ts'

export type SurfacePose = { at: XYZ; q: Rotation }
export type Segment = SurfacePose & { site: Touch['site']; radius: number; length: number }
export type Previous = Map<Body | Panel | Chest | Item, SurfacePose[]>

const length = (a: XYZ) => Math.hypot(a.x, a.y, a.z)
const scale = (a: XYZ, k: number) => ({ x: a.x * k, y: a.y * k, z: a.z * k })
const sub = (a: XYZ, b: XYZ) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: XYZ, b: XYZ) => a.x * b.x + a.y * b.y + a.z * b.z

function segment(site: Segment['site'], radius: number, a: XYZ, b: XYZ = a): Segment {
  const d = sub(b, a)
  const span = length(d)
  // Shortest rotation from the vertical capsule axis to this segment.
  const w = span + d.y
  const n = Math.hypot(d.z, d.x, w)
  const q =
    n > 1e-9
      ? { x: d.z / n, y: 0, z: -d.x / n, w: w / n }
      : span
        ? { x: 1, y: 0, z: 0, w: 0 }
        : upright
  return { site, at: travel(a, b, 0.5), q, radius, length: span }
}

function sole(ankle: XYZ, yaw: number, lift: number, size: number) {
  const at = (ahead: number) => ({
    x: ankle.x + Math.sin(yaw) * ahead * size,
    y: 0.039 * size + lift,
    z: ankle.z + Math.cos(yaw) * ahead * size,
  })
  // The exported sole spans -0.052 to +0.207 m from the ankle.
  return { heel: at(-0.018), toe: at(0.17), radius: 0.038 * size }
}

// Same two-link geometry and pole convention as the rig. The root can
// bob in animation, so allow full extension if the ankle lies beyond it.
function joint(a: XYZ, b: XYZ, pole: XYZ, upper: number, lower: number) {
  const line = sub(b, a)
  const d = Math.max(1e-7, length(line))
  const axis = scale(line, 1 / d)
  const normal = sub(pole, scale(axis, dot(pole, axis)))
  const along = clamp((upper ** 2 + d ** 2 - lower ** 2) / (2 * d), 0, d)
  const bend = scale(
    normal,
    Math.sqrt(Math.max(0, upper ** 2 - along ** 2)) / Math.max(1e-7, length(normal)),
  )
  return sub(travel(a, b, along / d), scale(bend, -1))
}

export function skin(p: Body, tick: number): Segment[] {
  const size = scaleOf(p)
  const base = torso(p, 0.977)
  const parts = [
    segment('head', 0.118 * size, torso(p, 1.587)),
    segment('torso', 0.147 * size, base, torso(p, 1.338)),
  ]
  const feet = p.feet ?? standing(p)
  const action = p.recovery?.active ?? p.active
  const c = action?.command
  const m = action?.stroke
  const cos = Math.cos(p.yaw),
    sin = Math.sin(p.yaw)
  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? 1 : -1
    const hip = {
      x: base.x + cos * 0.072 * sign * size,
      y: base.y,
      z: base.z - sin * 0.072 * sign * size,
    }
    const step = limb(p, feet, side)
    const driven = m && c?.action === 'strike' && c.limb === 'foot' && c.side === side
    let foot: Pick<typeof step, 'x' | 'lift' | 'z'> = step
    if (driven) {
      const v = sub(m.at, { x: p.x, y: 0, z: p.z })
      const pad = scale({ x: v.x * cos - v.z * sin, y: v.y, z: v.z * cos + v.x * sin }, 1 / size)
      const fade = p.recovery ? 1 - ease((tick - p.recovery.tick) / recoveryTime(p)) : 1
      const drive = drivenFoot(side, pad, sampleStroke(m, p.recovery?.tick ?? tick), fade)
      foot = { x: drive.x * size, z: drive.z * size, lift: drive.lift * size }
    }
    const ankle = inFront(p, foot.x, 0.081 * size + foot.lift, foot.z)
    const outward = sign * (0.044 + 0.155 * (p.bend ?? 0))
    const pole = { x: sin + cos * outward, y: 0, z: cos - sin * outward }
    const knee = joint(hip, ankle, pole, 0.456 * size, 0.444 * size)
    parts.push(segment('legs', 0.079 * size, knee, hip), segment('legs', 0.064 * size, ankle, knee))
    // The separate motor sweep owns the leading pad of a strike.
    const shoe = sole(ankle, p.yaw + step.yaw, foot.lift, size)
    parts.push(segment('feet', shoe.radius, shoe.heel, shoe.toe))
  }
  return parts
}

// A descending shoe must yield to a small support. Driving a kinematic
// sole straight through the ground can otherwise eject a trapped object.
// Use a flat sole with rounded ends over a conservative footprint, allowing
// lateral collisions below the top to push an article along the floor.
function supportAt(shoe: ReturnType<typeof sole>, box: Box) {
  const { heel: a, toe: b, radius } = shoe
  const h = top(box)
  if (box.y > 0.012 || h > 0.14 || h > a.y + 0.0001) return 0
  const r = footprint(box)
  if (!crosses(a, b, footprint(box, radius))) return 0
  if (crosses(a, b, r)) return h
  const gap = (p: Point) =>
    Math.hypot(p.x - clamp(p.x, r.left, r.right), p.z - clamp(p.z, r.far, r.near))
  let d = Math.min(gap(a), gap(b))
  for (const x of [r.left, r.right])
    for (const z of [r.far, r.near]) d = Math.min(d, segmentDistance(a, b, { x, z }))
  return d >= radius ? 0 : h
}

export function supportSoles(s: State, events: Event[], nearby: boolean) {
  for (const p of s.people) {
    const f = p.feet
    if (!f || (!nearby && !f.support)) continue
    const size = scaleOf(p)
    const old = f.support
    delete f.support
    const supported = { left: 0, right: 0 }
    let pressure = 0
    for (const side of ['left', 'right'] as const) {
      const prior = old?.[side] ?? 0
      const foot = limb(p, f, side)
      const ankle = inFront(p, foot.x, 0.081 * size + foot.lift, foot.z)
      const shoe = sole(ankle, p.yaw + foot.yaw, Math.max(foot.lift, prior), size)
      let h = 0
      for (const i of s.items) {
        const b = resting(i)
        if (b) h = Math.max(h, supportAt(shoe, b))
      }
      const height = Math.max(h, prior - 0.009)
      if (height > foot.lift + 1e-7) {
        supported[side] = height
        if (!prior && h) pressure = Math.max(pressure, Math.min(0.75, 0.22 + 10 * h))
      }
    }
    if (supported.left || supported.right) f.support = supported
    if (pressure)
      events.push({
        kind: 'touch',
        actor: p.id,
        tick: s.tick,
        touch: { site: 'feet', direction: 'against', strength: pressure },
      })
  }
}

export function itemPose(s: State, i: Item): SurfacePose | undefined {
  const l = i.location
  let base = resting(i) ?? carriedBox(s, i)
  if (!base && 'owner' in l && !l.loadOffset) {
    const p = s.people.find((p) => p.id === l.owner)!
    base = atGrip(i, desiredGrip(s, p, l.hand, i))
  }
  if (base) return { at: center(i, base), q: i.rotation ?? upright }
}

export const guided = (s: State, i: Item) =>
  'owner' in i.location || s.people.some((p) => p.active?.slide?.item === i.id)

// A resting article may never have had a momentum record. Use a
// conservative broad phase for a moving body and let the solver alone
// decide contact. No walking instruction needs a list of loose objects.
function nearBody(p: Body, parts: Segment[], i: Item) {
  if (!('at' in i.location)) return false
  const a = center(i, i.location.at)
  const radius = Math.hypot(i.width, i.height, i.depth) / 2
  if (Math.hypot(p.x - a.x, p.z - a.z) > 1.25 + radius) return false
  return parts.some((b) => length(sub(b.at, a)) < b.radius + b.length / 2 + radius + 0.09)
}

// Take only one end of a tick. A newly seized item has no previous
// driven pose, so changing ownership never sweeps it through the room.
export function beforeMotion(s: State) {
  if (!s.momentum || !s.dynamics || !s.items.length) return
  const poses: Previous = new Map()
  let nearby = false
  if (s.items.some((i) => 'at' in i.location)) {
    for (const p of s.people) {
      if (
        !p.motion &&
        !p.turn &&
        !p.feet?.step &&
        !p.active &&
        !p.queue.length &&
        !p.recovery &&
        !p.bend
      )
        continue
      const parts = skin(p, s.tick)
      poses.set(p, parts)
      if (s.items.some((i) => nearBody(p, parts, i))) nearby = true
    }
  }
  const carrying = s.loadDynamics && s.items.some(({ location: l }) => 'owner' in l && l.loadOffset)
  if (
    !nearby &&
    !carrying &&
    !s.items.some((i) => i.momentum) &&
    !s.people.some((p) => p.active?.stroke)
  )
    return
  for (const p of s.people) if (!poses.has(p)) poses.set(p, skin(p, s.tick))
  for (const p of s.panels)
    if (p.rail && !p.open)
      poses.set(p, [{ at: { x: p.x, y: p.y + p.height / 2, z: p.z }, q: upright }])
  for (const c of s.cases) poses.set(c, [lidPose(c)])
  for (const i of s.items)
    if (guided(s, i)) {
      const pose = itemPose(s, i)
      if (pose) poses.set(i, [pose])
    }
  return { poses, nearby }
}
