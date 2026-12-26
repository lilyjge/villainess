import { angle, clamp, distance } from '../core/plan.ts'
import { footPhase } from './footing.ts'
import { hz } from '../core/gait.ts'
import { stride } from '../core/walking.ts'
import type { Body } from './types.ts'

// Release folded hands slowly when setting out. The legs may pause for a
// turn on the way. Arm swing has a separate rhythm and decays with speed.
export type Carriage = { release: number; swing: number }
export function carryThrough(p: Body) {
  const c = p.carriage
  if (!c) return
  const walking =
    p.active?.command.action === 'walk' &&
    !!p.active.path.length &&
    (p.active.command.follow === undefined || p.motion > 0.06)
  const direction = walking ? 1 / 0.62 : -1 / 0.82
  c.release = clamp(c.release + direction / hz)
  const drive = p.feet ? p.motion * (1 - 0.46 * clamp(Math.abs(p.turn) / 4)) : p.motion
  const forward =
    p.feet?.direct && p.velocity ? stride(p.yaw, p.velocity.x, p.velocity.z).forward : 1
  const desired = drive * forward * Math.cos((p.feet ? footPhase(p.feet) : p.stride) + 0.12)
  c.swing += (desired - c.swing) * 0.39
  if (Math.abs(c.swing) < 0.0001 && p.motion < 0.0001) c.swing = 0
}

// Aim a little into an intended turn. Read the current motor command and
// its next step only, with no search for people, destinations or obstacles.
export function turnLead(p: Body) {
  const a = p.active,
    c = a?.command
  if (!p.carriage || !a || !c || (c.action !== 'turn' && c.action !== 'walk')) return 0
  const to = a.path[0]
  const yaw =
    c.action === 'turn'
      ? c.yaw
      : to && distance(p, to) > 0.015
        ? Math.atan2(to.x - p.x, to.z - p.z)
        : p.yaw
  const remaining = angle(yaw - p.yaw)
  return Math.sign(remaining) * clamp((Math.abs(remaining) - 0.15) * 0.67, 0, 0.48)
}
