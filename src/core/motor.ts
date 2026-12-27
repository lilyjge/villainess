// Motion toward a point, in metres and simulation ticks. The actuator
// supplies limits and its contact clock. This layer cannot see objects,
// decide what the movement means or apply the result of a contact.
import { clamp, ease, mix, type Point } from './plan.ts'

type XYZ = Point & { y: number }
export type Drive = {
  duration: number
  latency: number
  maxStep: number
  radius: number
}
export type Correction = {
  goal?: XYZ
  waiting?: { at: XYZ; due: number }
}
export type MotionTarget = {
  start: number
  contactAt?: XYZ
  correction?: Correction
}

const distance = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const finite = (q: XYZ) => !!q && [q.x, q.y, q.z].every(Number.isFinite)

// The caller chooses the phase curve and clearance. A target can be an
// ankle, wrist or tool tip. No pivot convention or ground height is assumed.
export function travel(from: XYZ, to: XYZ, phase: number, lift = 0) {
  return {
    x: mix(from.x, to.x, phase),
    y: mix(from.y, to.y, phase) + lift,
    z: mix(from.z, to.z, phase),
  }
}

// Prepare, drive through the aim, then ease away. The same clock and
// position samples drive the contact sweep, release velocity and pose.
export type Stroke = {
  start: number
  prepare: number
  drive: number
  recover: number
  from: XYZ
  ready: XYZ
  end: XYZ
  at: XYZ
  stopped?: number
}
export function sampleStroke(m: Stroke, tick: number) {
  const t = tick - m.start
  const u = clamp((t - m.prepare) / m.drive)
  const at =
    t < m.prepare ? travel(m.from, m.ready, ease(t / m.prepare)) : travel(m.ready, m.end, ease(u))
  const back = ease((tick - (m.stopped ?? m.start + m.prepare + m.drive)) / m.recover)
  return { at, u, back, weight: ease(t / Math.max(1, m.prepare)) * (1 - back) }
}

export function validTarget(a: MotionTarget, origin: XYZ, tick: number, drive: Drive) {
  const c = a.correction
  if (c === undefined) return true
  if (
    !c ||
    !finite(origin) ||
    !Number.isSafeInteger(a.start) ||
    a.start > tick ||
    tick >= a.start + drive.duration
  )
    return false
  const close = (q: XYZ) => finite(q) && distance(origin, q) <= drive.radius
  const { goal, waiting } = c
  if (!goal && !waiting) return false
  if (
    a.contactAt !== undefined &&
    (!goal ||
      !close(a.contactAt) ||
      distance(origin, a.contactAt) > drive.maxStep * (tick - a.start) + 1e-8)
  )
    return false
  if (goal !== undefined && !close(goal)) return false
  return (
    waiting === undefined ||
    !!(
      waiting &&
      close(waiting.at) &&
      Number.isSafeInteger(waiting.due) &&
      waiting.due > tick &&
      waiting.due <= tick + drive.latency &&
      waiting.due <= a.start + drive.duration
    )
  )
}

export function propose(a: MotionTarget, origin: XYZ, tick: number, at: XYZ, drive: Drive) {
  if (
    !Number.isSafeInteger(tick) ||
    tick < a.start ||
    tick + drive.latency > a.start + drive.duration ||
    !finite(origin) ||
    !finite(at) ||
    distance(at, origin) > drive.radius ||
    a.correction?.waiting
  )
    return false
  const c = (a.correction ??= {})
  c.waiting = { at: { ...at }, due: tick + drive.latency }
  return true
}

export function advanceTarget(a: MotionTarget, origin: XYZ, tick: number, drive: Drive) {
  const c = a.correction
  if (!c) return
  if (c.waiting && tick >= c.waiting.due) {
    c.goal = c.waiting.at
    delete c.waiting
  }
  const to = c.goal,
    from = a.contactAt ?? origin
  const left = a.start + drive.duration - tick
  if (to) {
    const d = distance(from, to)
    if (d > 0.0001) {
      const f = Math.min(drive.maxStep / d, 1 / Math.min(4, Math.max(1, left + 1)))
      a.contactAt = travel(from, to, f)
    }
  }
  if (left <= 0) delete a.correction
}

// Use a cue only while it still leaves time for movement. As an actuator
// nears the target it can occlude the cue. Reject a sudden late swerve.
export function steer(
  a: MotionTarget,
  origin: XYZ,
  tick: number,
  cue: { target: XYZ; velocity: XYZ },
  drive: Drive,
) {
  const elapsed = tick - a.start
  const closing = elapsed > 0.6 * drive.duration
  if (!a.correction) {
    if (closing) return 'stop'
    const threshold = elapsed <= 0.28 * drive.duration ? 0.011 : 0.026
    if (distance(cue.target, origin) < threshold) return 'wait'
  }
  const left = drive.duration - elapsed
  const dt = Math.min(5, left)
  const at = {
    x: cue.target.x + cue.velocity.x * dt,
    y: cue.target.y + cue.velocity.y * dt,
    z: cue.target.z + cue.velocity.z * dt,
  }
  const previous = a.correction?.goal
  if (closing && previous && distance(at, previous) > 0.00009 * left * left) return 'stop'
  return propose(a, origin, tick, at, drive) ? 'adjust' : 'stop'
}
