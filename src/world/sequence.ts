import { measured, eyeLevel } from '../core/body.ts'
import { distance } from '../core/plan.ts'
import { bearingTo, inFront } from './geometry.ts'
import type { Active, Body, Command, Hand, XYZ } from './types.ts'

// Capture visible surfaces once. Leave relative movements relative until
// their own start, so a turn or a walk can change the next hand movement.
export type Move =
  | Command
  | { action: 'walk'; offset: [number, number, number]; holdFacing?: true }
  | { action: 'walk'; toward: XYZ; gap: number; facing?: number }
  | { action: 'turn'; by: number }
  | { action: 'look'; toward: XYZ }
  | { action: 'slide'; hand: Hand; at: XYZ; shift: [number, number] }
  | { action: 'offer'; hand: Hand; offset: [number, number, number]; holdTicks: number }

export type Order = { id: number; index: number; total: number }
export type Queued = Command | (Move & { order: Order })
export function orderOf(p: Pick<Body, 'active' | 'queue'>) {
  const next = p.queue[0]
  return p.active?.order ?? (next && 'order' in next ? next.order : undefined)
}

export function approach(p: Body, point: XYZ, gap: number, facing?: number): Command | null {
  const r = distance(p, point)
  const eyes = measured(p, eyeLevel)
  if (!Number.isFinite(gap) || gap < 0.4 || gap > 3 || r < 0.01) return null
  if (facing !== undefined && r > gap) {
    if (!Number.isFinite(facing)) return null
    return {
      action: 'walk',
      to: { x: point.x - Math.sin(facing) * gap, z: point.z - Math.cos(facing) * gap },
      facing,
      pitch: Math.atan2(eyes - point.y, gap),
    }
  }
  const scale = Math.max(0, 1 - gap / r)
  return {
    action: 'walk',
    to: { x: p.x + (point.x - p.x) * scale, z: p.z + (point.z - p.z) * scale },
    facing: Math.atan2(point.x - p.x, point.z - p.z),
    pitch: Math.atan2(eyes - point.y, Math.min(r, gap)),
  }
}
export function directStep(p: Body, left: number, forward: number): Command | null {
  if (![left, forward].every(Number.isFinite) || Math.hypot(left, forward) > 1.5) return null
  const { x, z } = inFront(p, left, 0, forward)
  return { action: 'walk', to: { x, z }, holdYaw: p.yaw, trail: [] }
}

export function prepare(p: Body, act: Move): Command | null {
  if ('by' in act) return { action: 'turn', yaw: p.yaw + act.by }
  if ('toward' in act && act.action === 'look')
    return { action: 'look', gaze: bearingTo(p, act.toward) }
  if ('gap' in act) return approach(p, act.toward, act.gap, act.facing)
  if ('offset' in act) {
    if (!Array.isArray(act.offset) || act.offset.length !== 3 || !act.offset.every(Number.isFinite))
      return null
    if (act.action === 'walk' && act.holdFacing !== undefined)
      return act.holdFacing === true && act.offset[1] === 0
        ? directStep(p, act.offset[0], act.offset[2])
        : null
    const at = inFront(p, ...act.offset)
    if (act.action === 'walk') return { action: 'walk', to: { x: at.x, z: at.z } }
    return { action: 'offer', hand: act.hand, at, holdTicks: act.holdTicks }
  }
  if ('shift' in act) {
    if (!Array.isArray(act.shift) || act.shift.length !== 2 || !act.shift.every(Number.isFinite))
      return null
    const end = inFront(p, act.shift[0], 0, act.shift[1])
    return {
      action: 'slide',
      hand: act.hand,
      at: act.at,
      delta: { x: end.x - p.x, z: end.z - p.z },
    }
  }
  return act
}

// Preserve the position in the sequence when an interrupted action
// resumes at an already committed physical point.
export function remainder(a: Active, c: Command): Queued {
  return a.order ? { ...c, order: a.order } : c
}
