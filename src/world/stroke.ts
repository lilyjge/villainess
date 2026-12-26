// One movement primitive for a driven pad or a carried load. The world
// checks contact at the achieved position, independent of the camera.
import { scaleOf } from '../core/body.ts'
import { clamp, distance } from '../core/plan.ts'
import { sampleStroke, travel, type Stroke } from '../core/motor.ts'
import { assembly, sameGrip, validHands } from './cargo.ts'
import { carryPose } from './change.ts'
import { touch, transfer } from './contact.ts'
import { feetReady, toe } from './footing.ts'
import { atGrip, handMass, held, inFront } from './geometry.ts'
import { shoulderAt } from './posture.ts'
import { pressure } from './kinematics.ts'
import { impulse, sweepContact } from './rigid.ts'
import {
  hz,
  type Body,
  type Emit,
  type Failure,
  type State,
  type StrokeCommand,
  type XYZ,
} from './types.ts'

export const driving = (c: { action: string }): c is StrokeCommand =>
  c.action === 'release' || c.action === 'strike'
const foot = (c: StrokeCommand) => c.action === 'strike' && c.limb === 'foot'
const span = (a: XYZ, b: XYZ) => Math.hypot(distance(a, b), a.y - b.y)
const finite = (v: XYZ) => !!v && [v.x, v.y, v.z].every(Number.isFinite)
export const validDrive = (c: StrokeCommand) =>
  (c.side === 'left' || c.side === 'right') &&
  Number.isFinite(c.power) &&
  c.power >= 0 &&
  c.power <= 1 &&
  (c.action === 'release' || ((c.limb === 'hand' || c.limb === 'foot') && finite(c.toward)))

export function validStroke(s: State, p: Body) {
  for (const a of [p.active, p.recovery?.active]) {
    if (!a) continue
    const c = a.command,
      m = a.stroke
    if (!driving(c)) {
      if (m !== undefined) return false
      continue
    }
    if (!s.dynamics || !validDrive(c)) return false
    if (m === undefined) {
      if (a.committed) return false
      continue
    }
    if (
      !m ||
      ![m.from, m.ready, m.end, m.at].every(
        (v) => finite(v) && distance(v, p) < 1.25 && v.y >= 0 && v.y < 2.5,
      ) ||
      ![m.drive, m.prepare, m.recover].every((t) => Number.isSafeInteger(t) && t >= 1 && t <= 90) ||
      !Number.isSafeInteger(m.start) ||
      m.start < a.start ||
      m.start > s.tick ||
      (m.stopped !== undefined &&
        (!Number.isSafeInteger(m.stopped) || m.stopped < m.start || m.stopped > s.tick)) ||
      (c.action === 'release' && !!held(s, p, c.side) === a.committed)
    )
      return false
  }
  return true
}

const pad = { foot: 0.032, hand: 0.038 }
export { toe }
function plan(s: State, p: Body, c: StrokeCommand): Stroke | Failure {
  const start = s.tick - 1
  const sign = c.side === 'left' ? 1 : -1
  const size = scaleOf(p)
  const capacity = 1 - 0.32 * (foot(c) ? (p.work?.legs ?? 0) : (p.work?.[c.side] ?? 0))
  const effort = Math.sqrt(c.power) * capacity
  if (c.action === 'release') {
    const item = held(s, p, c.side)
    if (!item) return 'empty hand'
    const from = p.steady?.[c.side] ?? carryPose(p, c.side)
    const kg = handMass(s, p, c.side)
    if (kg > p.lift) return 'grip'
    // Begin tracking the grip even for one loose article. Sweep the
    // complete assembly in advanceHands before opening the fingers.
    const saved = p.steady
    p.steady = { ...saved, [c.side]: from }
    if (!validHands(s)) {
      if (saved) p.steady = saved
      else delete p.steady
      return 'obstruction'
    }
    const f = (effort * size) / Math.sqrt(1 + (4 * kg) / p.lift)
    const move = (forward: number, up: number) => ({
      x: from.x + Math.sin(p.yaw) * forward * f,
      y: from.y + up * f,
      z: from.z + Math.cos(p.yaw) * forward * f,
    })
    const ready = move(-0.08, -0.115),
      end = move(0.245, 0.061)
    return {
      start,
      from,
      at: from,
      ready,
      end,
      prepare: f ? 17 : 6,
      drive: f ? 12 : 2,
      recover: 22,
    }
  }
  const leg = foot(c)
  if (leg && p.support) return 'no support'
  if (!leg && held(s, p, c.side)) return 'occupied'
  const goal = c.toward
  const dx = goal.x - p.x,
    dz = goal.z - p.z
  const depth = (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / size
  const side = (sign * (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw))) / size
  if (
    leg
      ? depth < 0.18 ||
        depth > 0.52 ||
        side < -0.045 ||
        side > 0.26 ||
        goal.y < -0.004 ||
        goal.y > 0.27 * size
      : depth < 0.14 || side < -0.17 || span(goal, shoulderAt(p, c.side)) > p.reach
  )
    return 'out of reach'
  const from = leg
    ? inFront(p, sign * 0.049 * size, toe.height * size, toe.ahead * size)
    : carryPose(p, c.side)
  const ready = leg
    ? inFront(p, sign * 0.092 * size, 0.064 * size, 0.065 * size)
    : inFront(p, sign * 0.24 * size, from.y + 0.28 * (goal.y - from.y), 0.15 * size)
  const length = span(ready, goal)
  // Follow through the visual point. A rigid surface can stop the
  // movement earlier. The input contains no mass or target identity.
  const end = travel(
    ready,
    goal,
    1 + ((0.03 + 0.045 * effort) * size) / Math.max(0.12 * size, length),
  )
  if (leg) end.y = Math.max(toe.height, end.y)
  else {
    const shoulder = shoulderAt(p, c.side)
    const r = span(shoulder, end)
    if (r > p.reach) Object.assign(end, travel(shoulder, end, p.reach / r))
  }
  const peak = (leg ? 0.72 : 0.56) + (leg ? 2.73 : 2.15) * effort
  const drive = clamp(Math.ceil((1.5 * span(ready, end) * hz) / peak), 7, 85)
  return {
    start,
    from,
    at: from,
    ready,
    end,
    prepare: leg ? 17 : 12,
    drive,
    recover: leg ? 25 : 20,
  }
}

function letGo(s: State, p: Body, c: StrokeCommand, m: Stroke, emit: Emit): Failure | null {
  const item = held(s, p, c.side)
  const at = p.steady?.[c.side]
  if (!item || !at) return 'empty hand'
  if (!sameGrip(p, c.side, m.at)) return 'blocked motion'
  const base = atGrip(item, at)
  const pieces = assembly(s, item, base)
  // Use the last completed stroke segment for the launch velocity. On
  // this tick the solver moves the object for the first time.
  const prior = sampleStroke(m, s.tick - 2).at
  transfer(p, item, { at: { x: base.x, y: base.y, z: base.z } }, emit, pieces)
  for (const i of pieces.keys()) {
    const k = i.kg * hz
    impulse(i, { x: k * (at.x - prior.x), y: k * (at.y - prior.y), z: k * (at.z - prior.z) })
  }
  return null
}

// No motion proceeds until both feet and pelvis have caught up with a
// preceding walk. A hit or release commits once, even across cancellation.
export function drive(s: State, p: Body, c: StrokeCommand, emit: Emit): boolean | Failure {
  const a = p.active!
  if (!a.stroke) {
    if (!feetReady(p) || p.motion > 0.01 || Math.abs(p.turn) > 0.04) return false
    const result = plan(s, p, c)
    if (typeof result === 'string') return result
    a.stroke = result
  }
  const m = a.stroke
  const { at, u, back } = sampleStroke(m, s.tick)
  if (!a.committed && c.action === 'release' && u > 0.54) {
    const failure = letGo(s, p, c, m, emit)
    if (failure) return failure
    a.committed = true
    p.revision++
  }
  if (c.action === 'strike' && !a.committed && span(m.at, at) > 1e-7) {
    const leg = foot(c)
    const hit = sweepContact(s, p, m.at, at, pad[c.limb] * scaleOf(p), leg ? 2.1 : 0.65, emit)
    if (hit) {
      m.at = travel(m.at, at, hit.time)
      m.stopped = s.tick
      const strength = clamp(0.14 + hit.magnitude * 0.9)
      if (leg) emit(p, { kind: 'touch', touch: { site: 'feet', strength, direction: 'against' } })
      else touch(p, c.side, emit, strength)
      if (hit.patch && hit.magnitude > 0.015)
        emit(hit.patch.person, { kind: 'touch', touch: pressure(hit.patch.site, hit.magnitude) })
      if (hit.magnitude > 0.001) {
        if (hit.item)
          emit(p, { kind: 'impact', item: hit.item.id, at: hit.point, impulse: hit.magnitude })
        emit(p, {
          kind: 'noise',
          sound: 'knock',
          at: hit.point,
          level: clamp(53 + 14 * Math.log10(hit.magnitude / 0.23), 22, 77),
        })
      }
      p.last = 'contact'
      a.committed = true
      p.revision++
    }
  }
  if (!m.stopped) m.at = at
  if (c.action === 'strike' && u === 1 && !a.committed) return 'miss'
  return back === 1
}
