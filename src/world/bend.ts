// Coordinate the body around a requested point. Planning consults only
// the remembered aim, the stance and the actor's own held load. Obstacles
// and other people are checked in the world when movement actually occurs.
import { scaleOf } from '../core/body.ts'
import { distance, ease } from '../core/plan.ts'
import { clearVolume, gripAnchor, held } from './geometry.ts'
import { torso, leanDepth } from './posture.ts'
import {
  contactTick,
  handTicks,
  releaseTicks,
  slideTicks,
  type Body,
  type Command,
  type Manipulation,
  type State,
  type XYZ,
} from './types.ts'

export const liftTicks = 56

export function lowAim(p: Body, c: Command) {
  return (
    !p.support &&
    (c.action === 'reach' || c.action === 'place' || c.action === 'slide') &&
    c.at.y < 0.85 * scaleOf(p) &&
    c.at.y >= -0.003
  )
}

export function waistAim(p: Body, c: Command) {
  return (
    !p.support &&
    (c.action === 'reach' || c.action === 'place' || c.action === 'slide') &&
    c.at.y >= 0.85 * scaleOf(p) &&
    c.at.y < 1.39 * scaleOf(p)
  )
}

export function aimGrip(s: State, p: Body, c: Manipulation) {
  const load = c.action === 'place' ? held(s, p, c.hand) : undefined
  const grip = load && gripAnchor(load)
  const { at } = c
  return grip ? { x: at.x + grip.x, y: at.y + grip.y, z: at.z + grip.z } : at
}

export function lower(s: State, p: Body, c: Command) {
  const incline = !!s.leanReach && waistAim(p, c)
  if (!('at' in c) || !('hand' in c) || (!incline && (!s.lowReach || !lowAim(p, c)))) return
  const { at } = c
  const dx = at.x - p.x,
    dz = at.z - p.z
  const sn = Math.sin(p.yaw),
    cs = Math.cos(p.yaw)
  const size = scaleOf(p)
  const ahead = (dx * sn + dz * cs) / size
  const across = (dx * cs - dz * sn) / size
  if (ahead < 0.19 || ahead > 0.835 || Math.abs(across) > 0.58) return
  const target = aimGrip(s, p, c)
  const side = (c.hand === 'left' ? 0.123 : -0.123) * size
  // Leave slack in the elbow. This only selects a posture, never adds
  // length to a short arm or grants a successful contact.
  const span = Math.min(0.554 * size, 0.925 * p.reach)
  let best = 0,
    nearest = Infinity
  for (let i = 0; i <= 50; i++) {
    const bend = (i / 50) * (incline ? leanDepth : 1)
    const q = torso({ x: p.x, z: p.z, yaw: p.yaw, bodyScale: p.bodyScale, bend }, 1.37, incline)
    q.x += side * cs
    q.z -= side * sn
    const d = Math.hypot(distance(q, target), q.y - target.y)
    if (d <= span) return bend || undefined
    if (d < nearest) {
      nearest = d
      best = bend
    }
  }
  return best || undefined
}

export function bendAt(p: Body, tick: number) {
  const a = p.active
  if (!a?.bend || !('hand' in a.command) || !('at' in a.command)) return 0
  const age = tick - a.start
  const left = handTicks(a.command, a) - age
  return a.bend * ease(age / (contactTick - 9)) * ease(left / liftTicks)
}

export function recoveryTime(p: Body) {
  const depth = (p.recovery?.bend ?? 0) / (p.recovery?.active.incline ? leanDepth : 1)
  return Math.max(releaseTicks, Math.ceil(liftTicks * Math.sqrt(depth)))
}

export function recover(p: Body, tick: number) {
  if (!p.recovery) return
  const f = (tick - p.recovery.tick) / recoveryTime(p)
  if (f >= 1) {
    if (p.recovery.bend) delete p.bend
    delete p.recovery
  } else if (p.recovery.bend) p.bend = p.recovery.bend * (1 - ease(f))
}

function blocked(s: State, p: Body, at: XYZ, r: number) {
  r *= scaleOf(p)
  return (
    !clearVolume(s, { ...at, y: at.y - r, width: 2 * r, height: 2 * r, depth: 2 * r }) ||
    s.people.some((q) => q !== p && distance(q, at) < 0.165 * scaleOf(q) + r)
  )
}

// A sideways correction can consume the slack originally left at the
// elbow. Increase an existing forward lean gradually, on the same planted
// feet and with the same head, hip and chest checks as the initial motion.
export function extendLean(s: State, p: Body) {
  const a = p.active
  if (!a?.incline || !a.bend || !a.contactAt || a.command.action !== 'reach') return
  const c = { ...a.command, at: a.contactAt }
  if (!waistAim(p, c)) return
  const next = lower(s, p, c)
  if (next && next > a.bend) a.bend = Math.min(next, a.bend + leanDepth / 60)
}

export function adjust(s: State, p: Body) {
  const next = bendAt(p, s.tick)
  if (next > (p.bend ?? 0)) {
    const q = { x: p.x, z: p.z, yaw: p.yaw, bodyScale: p.bodyScale, bend: next, active: p.active }
    if (p.active?.incline && blocked(s, p, torso(q, 1.355), 0.138)) return false
    if (blocked(s, p, torso(q, 1.52), 0.14) || blocked(s, p, torso(q, 0.977), 0.143)) return false
  }
  if (!next) delete p.bend
  else p.bend = next
  return true
}

export function prepareBend(s: State, p: Body) {
  const a = p.active!
  const bend = lower(s, p, a.command)
  if (!bend) return
  a.bend = bend
  if (waistAim(p, a.command)) a.incline = true
  if (a.command.action === 'slide') a.handEnd = contactTick + slideTicks + liftTicks
}

export function validBend(s: State, p: Body) {
  const valid = (x: number) => Number.isFinite(x) && x > 0 && x <= 1
  for (const move of [p.active, p.recovery?.active]) {
    if (move?.incline !== undefined) {
      if (
        move.incline !== true ||
        !s.leanReach ||
        move.bend === undefined ||
        !valid(move.bend) ||
        move.bend > leanDepth ||
        !waistAim(p, move.command)
      )
        return false
    } else if (
      move?.bend !== undefined &&
      (!s.lowReach || !valid(move.bend) || !lowAim(p, move.command))
    )
      return false
  }
  const r = p.recovery
  if (
    r?.bend !== undefined &&
    (!r.active?.bend ||
      !valid(r.bend) ||
      r.bend > r.active.bend ||
      p.active ||
      !Number.isSafeInteger(r.tick) ||
      r.tick > s.tick ||
      s.tick - r.tick >= recoveryTime(p))
  )
    return false
  const depth = r?.bend
    ? r.bend * (1 - ease((s.tick - r.tick) / recoveryTime(p)))
    : bendAt(p, s.tick)
  return depth ? p.bend === depth && valid(depth) : p.bend === undefined
}
