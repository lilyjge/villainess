// A seat is a contact, never a named destination. Pick the near edge of a
// low, stable horizontal surface. Check the swept volume again only when
// the feet actually arrive. Nobody reserves a spot across the room.
import { scaleOf } from '../core/body.ts'
import { angle, clamp, clearance, distance, type Point } from '../core/plan.ts'
import {
  atGrip,
  held,
  hitsSitter,
  clearVolume,
  contains,
  obstructs,
  overlaps,
  itemVolume,
  seatedVolume,
  throughWall,
  top,
} from './geometry.ts'
import { seatBack, seatHigh, seatInset, seatLow, seatTicks, torso } from './posture.ts'
import type { Body, Box, Failure, State, XYZ } from './types.ts'

export type SeatPlan = { surface: number; height: number; stance: Point; yaw: number }
const tolerance = 0.003 // perspective depth reconstruction near the limit of a step
const halfWidth = 0.23
const front = seatBack - seatInset

function edge(table: Box, p: Body, at: Point, surface: number): SeatPlan | null {
  const height = top(table)
  const size = scaleOf(p)
  if (height < seatLow * size || height > seatHigh * size) return null
  const dx = p.x - table.x,
    dz = p.z - table.z
  const side = Math.abs(dx) - table.width / 2 > Math.abs(dz) - table.depth / 2
  const sign = (side ? dx : dz) >= 0 ? 1 : -1
  const depth = side ? table.width : table.depth
  const along = (side ? table.depth : table.width) / 2 - halfWidth * size
  if (depth < 2 * seatInset * size || along < 0) return null
  const axis = side ? 'z' : 'x'
  const a = table[axis] + clamp(at[axis] - table[axis], -along, along)
  const out = sign * (depth / 2 + front * size)
  const stance = side ? { x: table.x + out, z: a } : { x: a, z: table.z + out }
  return { surface, height, stance, yaw: side ? (sign * Math.PI) / 2 : sign === 1 ? 0 : Math.PI }
}

export function findSeat(s: State, p: Body, at: XYZ): SeatPlan | Failure {
  if (distance(p, at) > 2.1) return 'out of reach'
  const i = s.tables.findIndex(
    (t) => contains(t, at, tolerance) && Math.abs(at.y - top(t)) <= tolerance,
  )
  if (i === -1) return 'no support'
  const plan = edge(s.tables[i], p, at, i)
  if (!plan) return 'no support'
  const head = torso(p, 1.55)
  if (throughWall(p, at, s) || s.panels.some((w) => !w.open && obstructs(head, at, w)))
    return 'blocked motion'
  return plan
}

// The feet are the stable reference even at peak trunk flexion.
export function seatClear(s: State, p: Body, height: number): Failure | null {
  const volume = seatedVolume(p, height)
  if (!clearVolume(s, volume)) return 'obstruction'
  if (
    s.items.some((i) => {
      const b = itemVolume(s, i)
      if (b && p.support && 'owner' in i.location && i.location.owner === p.id)
        return hitsSitter(p, b, p)
      return b && overlaps(b, volume)
    })
  )
    return 'occupied'
  const back = {
    x: p.x - seatBack * scaleOf(p) * Math.sin(p.yaw),
    z: p.z - seatBack * scaleOf(p) * Math.cos(p.yaw),
  }
  for (const other of s.people) {
    if (other === p) continue
    if (distance(back, other) < clearance * 2) return 'occupied'
    if (other.support && overlaps(volume, seatedVolume(other, other.support.height)))
      return 'occupied'
    const a = other.active
    if (a?.committed && a.command.action === 'offer' && a.released === undefined) {
      const load = held(s, other, a.command.hand)
      if (load && overlaps(volume, atGrip(load, a.command.at))) return 'occupied'
    }
  }
  return null
}

export function validSupport(s: State, p: Body) {
  if (p.support === undefined) return true
  const support = p.support
  if (
    !support ||
    !Number.isInteger(support.surface) ||
    !s.tables[support.surface] ||
    !Number.isInteger(support.descent) ||
    support.descent < 1 ||
    support.descent > seatTicks
  )
    return false
  const plan = edge(s.tables[support.surface], p, p, support.surface)
  return (
    !!plan &&
    support.height === plan.height &&
    distance(p, plan.stance) < 1e-6 &&
    Math.abs(angle(plan.yaw - p.yaw)) < 1e-6 &&
    !seatClear(s, p, plan.height)
  )
}
