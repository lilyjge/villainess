// Move a supported stack in the simulator. Each item keeps its mass,
// size, surface properties and offset. The renderer follows the reached
// grip. No named props or scene graph queries enter collision decisions.
import { scaleOf } from '../core/body.ts'
import { travel } from '../core/motor.ts'
import { distance, ease, mix } from '../core/plan.ts'
import { carryPose, together } from './change.ts'
import { posture, seatBack, shoulderAt } from './posture.ts'
import { recoveryTime, liftTicks } from './bend.ts'
import { stack } from './loads.ts'
import {
  atGrip,
  carriedBox,
  clearVolume,
  gripAnchor,
  held,
  offsetBox,
  overlaps,
  spaceFree,
  throughWall,
} from './geometry.ts'
import {
  contactTick,
  exchangeTicks,
  handTicks,
  lowerOfferTicks,
  type Body,
  type Box,
  type Hand,
  type Item,
  type State,
  type XYZ,
} from './types.ts'

export type Pieces = Map<Item, Box>
export function assembly(s: State, item: Item, box: Box): Pieces {
  const pieces: Pieces = new Map([[item, box]])
  const loc = item.location
  if ('at' in loc || loc.loadOffset || !item.bearingKg) return pieces
  for (const other of s.items) {
    const l = other.location
    if ('owner' in l && l.owner === loc.owner && l.hand === loc.hand && l.loadOffset)
      pieces.set(other, offsetBox(other, box, l.loadOffset))
  }
  return pieces
}
export const mass = (pieces: Pieces) => [...pieces.keys()].reduce((kg, i) => kg + i.kg, 0)
export function freeHand(p: Body, hand: Hand) {
  if (!p.steady) return
  delete p.steady[hand]
  if (!p.steady.left && !p.steady.right) delete p.steady
}
export function holdLevel(p: Body, hand: Hand, b: Box, item: Item) {
  const a = gripAnchor(item)
  ;(p.steady ??= {})[hand] = { x: b.x + a.x, y: b.y + a.y, z: b.z + a.z }
}

function hasLoad(s: State, p: Body, hand: Hand) {
  return s.items.some(
    ({ location: l }) =>
      'owner' in l && l.owner === p.id && l.hand === hand && l.loadOffset !== undefined,
  )
}

const hands = ['left', 'right'] as const
const point = (v: XYZ) => v && [v.x, v.y, v.z].every(Number.isFinite)
// A loose body can slide across the moving top and be pushed clear.
// Resolve it with the moving surface solver instead of counting small
// numerical contact overlap as an immovable wall in the hand sweep.
function movingPieces(s: State, pieces: Pieces) {
  const group = new Set(pieces.keys())
  if (s.loadDynamics) for (const i of s.items) if (i.momentum) group.add(i)
  return group
}
export function validHands(s: State) {
  for (const p of s.people) {
    if (p.steady === undefined) continue
    if (
      !p.steady ||
      !Object.keys(p.steady).length ||
      Object.keys(p.steady).some((key) => key !== 'left' && key !== 'right')
    )
      return false
    for (const hand of hands) {
      const at = p.steady[hand]
      if (at === undefined) continue
      const root = held(s, p, hand)
      if (!point(at) || !root || root.grip > p.span) return false
      // Include the full seated setback during a blocked transition.
      if (
        distance(p, at) > p.reach + seatBack * scaleOf(p) + 0.123 * scaleOf(p) + 0.001 ||
        at.y > 1.37 * scaleOf(p) + p.reach + 0.001 ||
        at.y < -0.001
      )
        return false
      const boxes = assembly(s, root, atGrip(root, at))
      if (
        mass(boxes) > p.lift + 1e-9 ||
        (boxes.size > 1 && (!s.carryLoads || !stack(boxes, new Set([root]))))
      )
        return false
      const group = movingPieces(s, boxes)
      for (const [item, b] of boxes) {
        if (b.y < -0.001 || !clearVolume(s, b) || !spaceFree(s, b, item, group, p)) return false
        for (const [other, c] of boxes) if (other !== item && overlaps(b, c)) return false
      }
    }
  }
  for (const item of s.items) {
    const l = item.location
    if (!('owner' in l) || l.loadOffset === undefined) continue
    const p = s.people.find((p) => p.id === l.owner)
    if (
      !s.carryLoads ||
      !p ||
      !held(s, p, l.hand)?.bearingKg ||
      !point(l.loadOffset) ||
      !carriedBox(s, item)
    )
      return false
  }
  return true
}

// In the resting carry the support is level, in front of the torso.
// Keep enough room for the rim when the grip is off centre.
export function desiredGrip(s: State, p: Body, hand: Hand, root: Item): XYZ {
  const a = p.recovery?.active ?? p.active
  const command = a?.command
  const anchor = gripAnchor(root)
  const side = hand === 'left' ? 1 : -1
  const size = scaleOf(p)
  const sit = p.support ? posture(p.support, size) : undefined
  const bend = p.bend ?? 0
  const sn = Math.sin(p.yaw),
    cs = Math.cos(p.yaw)
  const front = anchor.x * sn + anchor.z * cs
  const rim = 0.5 * (Math.abs(sn) * root.width + Math.abs(cs) * root.depth)
  const across = side * (0.225 + 0.038 * bend) * size
  const forward =
    Math.max(0.28 * size, 0.16 * size + rim + front) + 0.172 * bend * size - (sit?.back ?? 0) * size
  const loose = !root.bearingKg || (!hasLoad(s, p, hand) && !(s.loadDynamics && p.steady?.[hand]))
  const rest = loose
    ? carryPose(p, hand)
    : {
        x: p.x + sn * forward + cs * across,
        y: (1.22 - 1.019 * bend - (sit?.drop ?? 0)) * size,
        z: p.z + cs * forward - sn * across,
      }
  if (a?.stroke && command?.action === 'release' && command.side === hand) {
    const blend = p.recovery ? ease((s.tick - p.recovery.tick) / recoveryTime(p)) : 0
    return travel(a.stroke.at, rest, blend)
  }
  if (!a || !command || !('hand' in command)) return rest
  const tick = p.recovery?.tick ?? s.tick
  const fade = p.recovery ? 1 - ease((s.tick - tick) / recoveryTime(p)) : 1
  const age = tick - a.start
  if (command.action === 'switch' && a.change) {
    const reach = fade * together(age)
    const point = a.change[hand]
    return travel(rest, point, reach, 0.036 * size * Math.sin(Math.PI * reach))
  }
  if (command.hand !== hand || !('at' in command)) return rest
  const withdraw = command.action === 'offer' ? lowerOfferTicks : a.bend ? liftTicks : 44
  const reach =
    fade * ease(age / (contactTick - 5)) * ease((handTicks(command, a) - age) / withdraw)
  const at = a.contactAt ?? command.at
  const grip = command.action === 'place' ? anchor : { x: 0, y: 0, z: 0 }
  const arch = Math.sin(Math.PI * reach)
  const outer = side * (bend ? 0.12 * size * arch : 0),
    ahead = bend ? 0.1 * size * arch : 0
  return travel(
    rest,
    {
      x: at.x + grip.x + sn * ahead + cs * outer,
      y: at.y + grip.y + 0.12 * size * arch,
      z: at.z + grip.z + cs * ahead - sn * outer,
    },
    reach,
  )
}

export function sameGrip(p: Body, hand: Hand, at: XYZ) {
  const a = p.steady?.[hand]
  return !a || Math.hypot(a.y - at.y, distance(a, at)) <= 0.001
}

function sweep(b: Box, dx: number, dy: number, dz: number): Box {
  return {
    x: b.x + dx / 2,
    y: b.y + Math.min(0, dy),
    z: b.z + dz / 2,
    width: b.width + Math.abs(dx),
    height: b.height + Math.abs(dy),
    depth: b.depth + Math.abs(dz),
  }
}

function clear(s: State, p: Body, root: Item, at: XYZ, to: XYZ, swept: Box[]) {
  const group = assembly(s, root, atGrip(root, at))
  const members = movingPieces(s, group)
  const local: Box[] = []
  for (const [item, b] of group) {
    const span = sweep(b, to.x - at.x, to.y - at.y, to.z - at.z)
    if (swept.some((box) => overlaps(box, span))) return false
    local.push(span)
    if (
      span.y < -0.001 ||
      throughWall(b, { x: b.x + to.x - at.x, z: b.z + to.z - at.z }, s) ||
      !clearVolume(s, span) ||
      !spaceFree(s, span, item, members, p)
    )
      return false
    if (
      s.people.some(
        (q) =>
          q !== p &&
          overlaps(span, {
            x: q.x,
            y: 0,
            z: q.z,
            height: 1.68 * scaleOf(q),
            width: 0.32 * scaleOf(q),
            depth: 0.32 * scaleOf(q),
          }),
      )
    )
      return false
  }
  swept.push(...local)
  return true
}

// Sweep from the last achieved grip, including after an interruption.
// Stop the whole stack at first resistance. No unsupported child is
// deposited and a completed grasp is never silently reversed.
export function advanceHands(s: State, p: Body, checkOnly = false): Hand | undefined {
  if (!p.steady) return
  const next: Partial<Record<Hand, XYZ>> = {}
  const swept: Box[] = []
  for (const hand of hands) {
    const at = p.steady[hand]
    if (!at) continue
    const root = held(s, p, hand)!
    const target = desiredGrip(s, p, hand, root)
    const shoulder = shoulderAt(p, hand)
    const reach = Math.hypot(distance(shoulder, target), shoulder.y - target.y)
    const t = p.reach / (reach || 1)
    const aim =
      reach <= p.reach
        ? target
        : {
            x: mix(shoulder.x, target.x, t),
            y: mix(shoulder.y, target.y, t),
            z: mix(shoulder.z, target.z, t),
          }
    const length = Math.hypot(distance(at, aim), aim.y - at.y)
    const f = Math.min(1, 0.054 / (length || 1))
    const to =
      f === 1 ? aim : { x: mix(at.x, aim.x, f), y: mix(at.y, aim.y, f), z: mix(at.z, aim.z, f) }
    if (length > 1e-9 && !clear(s, p, root, at, to, swept)) return hand
    next[hand] = to
  }
  if (!checkOnly) {
    Object.assign(p.steady, next)
    // A lone article normally follows the rig. Return to that attachment
    // when it is back at the same resting grip, never through a barrier.
    const active = p.recovery?.active ?? p.active
    if (
      (!active?.change || (!p.recovery && s.tick - active.start >= exchangeTicks)) &&
      !active?.stroke
    )
      for (const hand of hands) {
        if (!next[hand] || !sameGrip(p, hand, carryPose(p, hand))) continue
        if (!hasLoad(s, p, hand) && !(s.loadDynamics && held(s, p, hand)?.bearingKg))
          freeHand(p, hand)
      }
  }
}
