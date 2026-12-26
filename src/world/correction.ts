// A visual controller can suggest another point. Keep that suggestion
// separate from the initial command, felt contact and ownership. No object
// lookup, plan revision or extra time is available to the hand.
import { contactTick, type Active, type XYZ } from './types.ts'

const lag = 6
const limit = 0.39
const maxStep = 0.014
const distance = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

export type Correction = {
  goal?: XYZ
  waiting?: { at: XYZ; due: number }
}

function finite(q: XYZ) {
  return !!q && [q.x, q.y, q.z].every(Number.isFinite)
}

export function correctable(a: Active) {
  return !a.order && !a.committed && (a.command.action === 'reach' || a.command.action === 'accept')
}

export function validCorrection(a: Active | null, tick: number) {
  if (a?.correction === undefined) return true
  if (!a.correction || !correctable(a) || !('at' in a.command)) return false
  const origin = a.command.at
  if (
    !finite(origin) ||
    !Number.isSafeInteger(a.start) ||
    a.start > tick ||
    tick >= a.start + contactTick
  )
    return false
  const close = (q: XYZ) => finite(q) && distance(origin, q) <= limit
  const { goal, waiting } = a.correction
  if (!goal && !waiting) return false
  if (
    a.contactAt !== undefined &&
    (!goal ||
      !close(a.contactAt) ||
      distance(origin, a.contactAt) > maxStep * (tick - a.start) + 1e-8)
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
      waiting.due <= tick + lag &&
      waiting.due <= a.start + contactTick
    )
  )
}

export function suggest(a: Active, tick: number, at: XYZ) {
  if (
    !correctable(a) ||
    !('at' in a.command) ||
    tick + lag > a.start + contactTick ||
    !Number.isSafeInteger(tick) ||
    tick < a.start ||
    !finite(a.command.at) ||
    !finite(at) ||
    distance(at, a.command.at) > limit
  )
    return false
  const c = (a.correction ??= {})
  if (c.waiting) return false
  c.waiting = { at: { ...at }, due: tick + lag }
  return true
}

export function adjustReach(a: Active, tick: number) {
  const c = a.correction
  if (!c || !('at' in a.command)) return
  if (c.waiting && tick >= c.waiting.due) {
    c.goal = c.waiting.at
    delete c.waiting
  }
  const to = c.goal
  const from = a.contactAt ?? a.command.at
  if (to) {
    const d = distance(from, to)
    if (d > 0.0001) {
      const f = Math.min(
        maxStep / d,
        1 / Math.min(4, Math.max(1, a.start + contactTick - tick + 1)),
      )
      a.contactAt = {
        x: from.x + (to.x - from.x) * f,
        y: from.y + (to.y - from.y) * f,
        z: from.z + (to.z - from.z) * f,
      }
    }
  }
  if (tick >= a.start + contactTick) delete a.correction
}
