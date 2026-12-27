import { hz } from '../core/gait.ts'
import { clamp, ease } from '../core/plan.ts'

// A transient rotation around the current aim, independent of a look or a bow.
// There is no semantic payload. A witness must see the movement for themselves.
export type HeadRequest = {
  axis: 'pitch' | 'yaw' | 'roll'
  degrees: number
  cycles: number
}
export type HeadMotion = HeadRequest & { start: number }
export type Inclination = { pitch: number; yaw: number; roll: number }

function period(move: HeadRequest) {
  const base = { pitch: 0.48, yaw: 0.65, roll: 1.02 }[move.axis]
  return Math.round((base + Math.abs(move.degrees) * 0.013) * hz)
}
export const headEnd = (move: HeadMotion) => move.start + period(move) * move.cycles

export function validHead(move: HeadMotion, tick: number) {
  return (
    !!move &&
    ['pitch', 'yaw', 'roll'].includes(move.axis) &&
    Number.isFinite(move.degrees) &&
    Math.abs(move.degrees) >= 2 &&
    Math.abs(move.degrees) <= 18 &&
    Number.isInteger(move.cycles) &&
    move.cycles >= 1 &&
    move.cycles <= 3 &&
    Number.isSafeInteger(move.start) &&
    move.start >= 0 &&
    move.start <= tick &&
    tick < headEnd(move)
  )
}

// Keyframes ease to rest at both ends. A repeated motion loses a little
// amplitude. Fade before the limits of a downward reach or an extreme look.
export function inclination(
  move: HeadMotion,
  tick: number,
  pitch: number,
  yaw: number,
): Inclination {
  const age = (tick - move.start) / period(move)
  const delta = { pitch: 0, yaw: 0, roll: 0 }
  if (age < 0 || age >= move.cycles) return delta
  const t = age % 1
  const turn = move.axis === 'yaw'
  const span = move.axis === 'roll' ? 0.32 : 0.5
  const shape = turn
    ? ease(t * 4) - 2 * ease((t - 0.25) * 2) + ease((t - 0.75) * 4)
    : ease(t / span) * ease((1 - t) / span)
  const room = turn ? 1.32 - Math.abs(yaw) : 1.15 - Math.abs(pitch)
  const strength = clamp(room / 0.32) * (1 - 0.13 * Math.floor(age))
  delta[move.axis] = ((move.degrees * Math.PI) / 180) * strength * shape
  return delta
}
