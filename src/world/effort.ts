import { angle, clamp, distance } from '../core/plan.ts'
import { hz, speed, tau } from '../core/gait.ts'
import { stride } from '../core/walking.ts'
import { handMass } from './geometry.ts'
import { seatTicks } from './posture.ts'
import { contactTick, type Body, type Hand, type State } from './types.ts'

// Dimensionless simulation state. Respiration follows recent work quickly,
// leg and arm loads accumulate more slowly. No resource bar or forced rest.
export type Work = { air: number; legs: number; left: number; right: number; phase: number }
export const atEase = (): Work => ({ air: 0, legs: 0, left: 0, right: 0, phase: 0 })
export function validWork(w: Work | undefined) {
  return (
    !!w &&
    [w.air, w.legs, w.left, w.right].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
    Number.isFinite(w.phase) &&
    w.phase >= 0 &&
    w.phase < tau
  )
}

// A relaxing arm loses accumulated load faster than one still supporting
// weight. Compare mass with the individual's capacity, not an object class.
function arm(s: State, p: Body, hand: Hand) {
  const work = p.work!
  const force = clamp(handMass(s, p, hand) / p.lift)
  const a = p.active
  const command = a?.command
  const extended =
    a &&
    command?.action === 'offer' &&
    a.committed &&
    command.hand === hand &&
    a.released === undefined &&
    s.tick - a.start >= contactTick
  const swing =
    a?.stroke &&
    command &&
    (command.action === 'release' || (command.action === 'strike' && command.limb === 'hand')) &&
    command.side === hand
      ? command.power
      : 0
  const demand = force * (extended ? 1.4 : 1) + swing * 0.72
  const k = work[hand]
  const gain = (demand ** 2 / 32 + (extended ? 0.006 : 0)) * (1 - k)
  const recovery = (k * (1 - force) ** 2) / (force ? 70 : 32)
  work[hand] = clamp(k + (gain - recovery) / hz)
  return demand
}

// Only completed motion counts. Turning toward a blocked path can take
// effort, but pushing against a wall cannot accumulate metres of walking.
export function exert(s: State, p: Body, prior: Pick<Body, 'x' | 'z' | 'yaw'>) {
  const w = p.work!
  const load = arm(s, p, 'left') + arm(s, p, 'right')
  const travel = clamp((distance(p, prior) * hz) / speed, 0, p.velocity ? 1.5 : 1)
  const turning = clamp((Math.abs(angle(p.yaw - prior.yaw)) * hz) / 4.05)
  const seated = p.support?.descent === seatTicks
  const changing = (p.support && !seated) || p.bend
  const a = p.active
  const leg =
    a?.stroke && a.command.action === 'strike' && a.command.limb === 'foot'
      ? 0.41 + a.command.power
      : 0
  const cost = p.feet?.direct ? stride(p.yaw, p.x - prior.x, p.z - prior.z).effort : 1
  const work = travel ** 2 * cost * (1 + 0.26 * load) + 0.14 * turning + (changing ? 0.55 : 0) + leg
  const drive = clamp(0.44 * work + 0.08 * load)
  const seconds = drive > w.air ? 4.8 : seated ? 6 : 9
  w.air = clamp(w.air + (drive - w.air) / (seconds * hz))
  w.phase = (w.phase + (w.air * 1.34) / hz) % tau
  const recovery = (seated ? 1 / 42 : (1 - Math.min(1, travel)) / 116) * w.legs
  w.legs = clamp(w.legs + (((1 - w.legs) * work) / 315 - recovery) / hz)
}

// Pressure changes comfortable pace only at substantial sustained effort.
// Contact, ownership and the decision to continue remain independent.
export function comfort(p: Body) {
  const w = p.work
  return w ? 1 - 0.17 * clamp((Math.max(w.legs, w.left, w.right) - 0.52) / 0.48) : 1
}

export type Sensation =
  | 'breathing more deeply'
  | 'breathing hard'
  | 'legs working'
  | 'legs tiring'
  | 'left arm working'
  | 'right arm working'
  | 'left arm tiring'
  | 'right arm tiring'
export function feltWork(w?: Work) {
  if (!w) return
  const feeling: Sensation[] = []
  if (w.air >= 0.55) feeling.push('breathing hard')
  else if (w.air >= 0.2) feeling.push('breathing more deeply')
  if (w.legs >= 0.52) feeling.push('legs tiring')
  else if (w.legs >= 0.22) feeling.push('legs working')
  for (const side of ['left', 'right'] as const) {
    if (w[side] >= 0.52) feeling.push(`${side} arm tiring`)
    else if (w[side] >= 0.22) feeling.push(`${side} arm working`)
  }
  return feeling.length ? feeling : undefined
}

export function strained(s?: Sensation[]) {
  return s?.some((x) => x.endsWith('tiring')) ?? false
}
