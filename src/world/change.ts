import { scaleOf } from '../core/body.ts'
import { ease } from '../core/plan.ts'
import { gripAnchor, inFront, shaft, held, overlaps, atGrip, contains } from './geometry.ts'
import { posture, torso, shoulderAt, type Posture } from './posture.ts'
import {
  contactTick,
  exchangeTicks,
  type Body,
  type Hand,
  type Item,
  type XYZ,
  type State,
} from './types.ts'

export const opposite = (h: Hand): Hand => (h === 'left' ? 'right' : 'left')

// The unloaded arm approaches a second contact before the carrying
// arm lets go. The same plateau drives both hands and the load sweep.
export function together(age: number) {
  return (
    ease(age / (contactTick - 7)) * ease((exchangeTicks - age) / (exchangeTicks - contactTick - 7))
  )
}

// Local coordinates of the resting grip are shared with the arm rig.
export function carryOffset(hand: Hand, seat?: Posture) {
  return {
    x: hand === 'left' ? 0.24 : -0.24,
    y: 1.22 - (seat?.drop ?? 0),
    z: 0.275 - (seat?.back ?? 0),
  }
}

export function carryPose(p: Body, hand: Hand) {
  const size = scaleOf(p)
  const { x, y, z } = carryOffset(hand, p.support && posture(p.support, size))
  return inFront(p, x * size, y * size, z * size)
}

// Candidate grip patches on the same box. Keep the original anchor
// fixed, prefer the receiving side, and leave space between the hands.
// For a narrow vertical cylinder the fingers wrap around its axis.
function patches(item: Item) {
  if (shaft(item)) return [0.18, 0.82, 0.5].map((r) => ({ x: 0, y: item.height * r, z: 0 }))
  const points: XYZ[] = []
  const grid = [-0.43, -0.26, -0.13, 0, 0.13, 0.26, 0.43]
  for (const i of grid)
    for (const k of grid) {
      if (item.shape === 'cylinder' && Math.hypot(i, k) > 0.5) continue
      points.push({ x: item.width * i, y: item.height, z: item.depth * k })
    }
  return points
}

export function nearTorso(p: Body) {
  const { x, z } = torso(p, 1.22)
  const size = scaleOf(p)
  return { x, z, y: 0, width: 0.32 * size, depth: 0.28 * size, height: 1.68 * size }
}

export function gripPairs(p: Body, hand: Hand, item: Item, stack: boolean) {
  const old = gripAnchor(item)
  const size = scaleOf(p)
  const seat = p.support && posture(p.support, size)
  const direction = hand === 'right' ? 1 : -1
  const cs = Math.cos(p.yaw),
    sn = Math.sin(p.yaw)
  const rim = (Math.abs(sn) * item.width + Math.abs(cs) * item.depth) * 0.5
  const rest = carryPose(p, opposite(hand))
  const body = nearTorso(p)
  const candidates = []
  for (const next of patches(item)) {
    const x = next.x - old.x,
      y = next.y - old.y,
      z = next.z - old.z
    const span = Math.hypot(x, y, z)
    const side = direction * (x * cs - z * sn)
    if (span < 0.014 * size || side < -0.012 * size) continue
    // For a lone article, leave space to bring it back to the
    // receiving side. A loaded support has its own adaptive carry pose.
    if (
      !stack &&
      overlaps(body, { ...item, x: rest.x - next.x, y: rest.y - next.y, z: rest.z - next.z })
    )
      continue
    const front = (old.x + x * 0.5) * sn + (old.z + z * 0.5) * cs
    const middle = inFront(
      p,
      0,
      (1.217 - (seat?.drop ?? 0)) * size,
      Math.max(0.365 * size, 0.185 * size + rim + front) - (seat?.back ?? 0) * size,
    )
    const end = (k: number) => ({ x: middle.x + k * x, y: middle.y + k * y, z: middle.z + k * z })
    const a = end(-0.5),
      b = end(0.5)
    candidates.push({
      points: hand === 'right' ? { left: b, right: a } : { left: a, right: b },
      score: side - 1.3 * Math.abs(span - 0.125 * size) - 0.51 * Math.abs(x * sn + z * cs),
    })
  }
  return candidates.sort((a, b) => b.score - a.score)
}

// The new or old hand owns the load at every saved tick, never both.
// Check the two contacts against the one box recovered from that grip.
export function validChange(s: State, p: Body) {
  const r = p.recovery
  for (const a of [p.active, r?.active]) {
    if (!a) continue
    const cmd = a.command
    if (cmd.action !== 'switch') {
      if (a.change !== undefined) return false
      continue
    }
    const hand = cmd.hand
    if (hand !== 'left' && hand !== 'right') return false
    // A refused attempt can be in recovery before either hand moved.
    if (a.change === undefined && r?.active === a && !a.committed) continue
    const age = (a === r?.active ? r.tick : s.tick) - a.start
    // A refusal at contact is already recovering on that tick.
    const latestBeforeContact = a === r?.active ? contactTick : contactTick - 1
    const heldBy = a.committed ? opposite(hand) : hand
    const item = held(s, p, heldBy)
    if (
      !item ||
      !p.steady?.[heldBy] ||
      held(s, p, opposite(heldBy)) ||
      a.shaft !== shaft(item) ||
      !a.change ||
      !Number.isSafeInteger(age) ||
      age < 0 ||
      age >= exchangeTicks ||
      (a.committed ? age < contactTick : age > latestBeforeContact)
    )
      return false
    const points = a.change
    for (const side of ['left', 'right'] as const) {
      const point = points[side]
      if (!point || ![point.x, point.y, point.z].every(Number.isFinite)) return false
      const shoulder = shoulderAt(p, side)
      if (
        Math.hypot(point.x - shoulder.x, point.y - shoulder.y, point.z - shoulder.z) >
        p.reach + 0.001
      )
        return false
    }
    const box = atGrip(item, points[heldBy])
    if (!contains(box, points.left, 0.001) || !contains(box, points.right, 0.001)) return false
  }
  return true
}
