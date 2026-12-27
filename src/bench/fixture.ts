// SI, palace axes. All positions here are centres, sizes are full extents.
// One y hinge from the carriage to a uniform beam, zero along +Z.
// The passive calibration swings about +X from -Y, clear of the desk.
import { hz } from '../core/gait.ts'
export { hz }
export const g = 9.81,
  length = 0.46,
  thickness = 0.036,
  armKg = 1.2,
  baseKg = 3
export const pad = 0.04,
  top = 0.76,
  height = top + 0.06,
  startX = 0.16
export const size = [0.14, 0.12, 0.2] as const
export const limit = 2.4,
  travel = 0.38,
  release = 42,
  ticks = 120
export const room = [
  { at: [0, -0.05, 0], size: [4, 0.1, 3] },
  { at: [0.35, top - 0.04, 0.47], size: [2, 0.08, 0.82] },
] as const
export type Trial = {
  name: string
  drop?: number
  elastic?: boolean
  standardPgs?: boolean
  pendulum?: boolean
  offset?: number
  mass?: number
  friction?: number
  mobile?: boolean
  stop?: boolean
  remove?: number
  cancel?: number
}
export const trials: Trial[] = [
  { name: 'Centre' },
  { name: 'Offset', offset: 0.065 },
  { name: 'Heavy', mass: 8 },
  { name: 'Rough', friction: 0.85 },
  { name: 'Recoil', mobile: true },
  { name: 'Barrier', stop: true },
  { name: 'Remove barrier', stop: true, remove: 36 },
  { name: 'Cancel early', cancel: 10 },
  { name: 'Cancel touching', cancel: 23 },
  { name: 'Cancel late', cancel: 66 },
  { name: 'Short drop', drop: 0.18 },
  { name: 'Long drop', drop: 0.5 },
  { name: 'Elastic drop', drop: 0.5, elastic: true },
  { name: 'Elastic · standard PGS', drop: 0.5, elastic: true, standardPgs: true },
  { name: 'Pendulum', pendulum: true },
]
export const rapierSettings = {
  allowedLinearError: 0.00004,
  predictionDistance: 0.0002,
  numSolverIterations: 1,
  numInternalPgsIterations: 16,
}
export const engines = ['Rapier', 'MuJoCo', 'Driven'] as const
export type Engine = (typeof engines)[number]
export function applicable(engine: Engine, t: Trial) {
  return engine !== 'Driven' || !(t.drop || t.pendulum || t.mobile)
}
export function setup(t: Trial) {
  // Centre the face at first touch on the circular sweep.
  const contactZ = Math.sqrt(length ** 2 - (startX - size[0] / 2 - pad) ** 2)
  return {
    x: startX,
    y: height + (t.drop ?? 0),
    z: contactZ + (t.offset ?? 0),
    kg: t.mass ?? 1.2,
    mu: t.friction ?? 0.26,
    pivot: t.pendulum ? 1.45 : height,
  }
}
export const inertia = armKg * (length ** 2 / 3 + thickness ** 2 / 12)
export const period = 2 * Math.PI * Math.sqrt(inertia / ((armKg * g * length) / 2))
export const kick = 0.35
export const command = {
  start: 6,
  rise: 30,
  reverse: release,
  end: 84,
  travel,
  limit,
  kp: 52,
  kd: 3.8,
}
export function drive(t: Trial, tick: number, q: number, w: number) {
  if (t.pendulum || t.drop) return { goal: 0, torque: 0 }
  const u = Math.min(tick, t.cancel ?? Infinity)
  const fraction = Math.max(
    0,
    Math.min(1, (u - command.start) / command.rise, (release + command.rise - u) / command.rise),
  )
  const goal = travel * fraction ** 2 * (3 - 2 * fraction)
  const active = tick >= command.start && tick < Math.min(t.cancel ?? Infinity, command.end)
  const torque = active
    ? Math.max(-limit, Math.min(limit, command.kp * (goal - q) - command.kd * w))
    : 0
  return { goal, torque }
}
// Acceptance bands fixed before comparing solvers. These are review flags,
// not a way to discard a failed trace.
export const tolerance = {
  impactSteps: 3,
  periodFraction: 0.02,
  penetration: 0.012,
  rest: 0.002,
  drift: 0.001,
  rebound: 0.045,
  barrier: 0.003,
  recovery: 0.03,
  distance: 0.025,
  angle: 0.08,
  impulse: 0.35,
  railMomentum: 0.02,
  slip: 0.002,
}
export type Pose = {
  x: number
  y: number
  z: number
  rotation: number[]
  vy: number
  q: number
  w: number
  tipX: number
  tipZ: number
  base: number
  momentum: number
}
export type Solver = {
  read(): Pose
  step(torque: number, goal: number, removed: boolean): number // +X normal force delivered by pad (N)
  save(): number[]
  free(): void
}
