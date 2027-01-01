// SI in gallery coordinates. Fixtures are centred, except the palace's
// existing floor, tables and panels which are converted from bottom height.
import type { Box, Panel, Item } from '../world/types.ts'
export { hz } from '../core/gait.ts'
export const baseRate = 720
export type Vec = [number, number, number]
export type Side = 'L' | 'R'
export const sides: Side[] = ['L', 'R']
export const sign = (side: Side) => (side === 'L' ? 1 : -1)
export type Person = {
  // Old recordings omit this and retain their original controller and skeleton.
  anatomy?: 'adult'
  x: number
  z: number
  // Omission preserves the original external orienting torque on old tapes.
  balance?: 'assisted' | 'off' | 'joints' | 'delayed'
  senseDelay?: number // 60 Hz ticks from body sample to delivery
  tighten?: boolean // respond to slip during an active grip
  fingers?: boolean // five separately driven digits on each hand
  eyes?: boolean // gaze hinges independent of the neck
  elevation?: number
  yaw?: number
  scale?: number
  fabric?: number
  pose?: Record<string, number>
}
export type Part = {
  at: Vec
  size: Vec
  fixed?: boolean
  shape?: 'cylinder' | 'sphere'
  finish?: Item['finish']
  color?: number
  kg?: number
  // MuJoCo combines two material values as sqrt(a * b).
  mu?: number
  loss?: number
  pieces?: Part[]
}
// Temperature in °C, finite heat capacity in J/K and contact conductance in W/K.
export type Heat = { degrees: number; capacity: number; conductance: number }
export type ObjectSetup = Part & {
  heat?: Heat
  // Initial pose is xyzw. Linear velocity at the body origin is world-space,
  // angular velocity is in the local frame of the free joint.
  orientation?: [number, number, number, number]
  velocity?: Vec
  spin?: Vec
}
// A line starts at the centre of its first end cap. Its local length
// axis is +X. Each link has a spherical joint unless it is rigid.
export type Cord = {
  at: Vec
  length: number
  links: number
  radius: number
  kg: number
  rigid?: boolean
  yaw?: number
  damping?: number
  stiffness?: number
  mu?: number
  color?: number
}
// A bonded pair of distinct parts can separate under the solved load.
// Indices refer to the free or fixed parts in this fixture's objects array.
export type Bond = { a: number; b: number; limitN: number }
// Equal-volume samples. Spacing in m, density in kg/m³, radial damping
// in 1/s and cohesive acceleration in m/s².
export type Fluid = {
  points: Vec[]
  spacing: number
  density: number
  damping?: number
  cohesion?: number
  color?: number
}
export type Fixture = {
  name: string
  people: Person[]
  tables?: Box[]
  panels?: Panel[]
  palace?: boolean
  gallery?: boolean
  floorMu?: number
  objects?: ObjectSetup[]
  fluid?: Fluid
  cords?: Cord[]
  bonds?: Bond[]
  leaves?: {
    part: Part
    axis: Vec
    travel: number
    start: number
    drag?: number
    solid?: boolean
  }[]
  lids?: { part: Part; stop: number; start: number }[]
  substeps?: number
  refine?: boolean
  stepRule?: 'speed' | 'force'
  noSlip?: boolean
}
export type Axis = {
  name: string
  region?:
    | 'Trunk'
    | 'Neck'
    | 'Eyes'
    | 'Shoulder'
    | 'Arm'
    | 'Wrist'
    | 'Palm'
    | 'Thumb'
    | 'Index'
    | 'Middle'
    | 'Ring'
    | 'Little'
    | 'Hip'
    | 'Knee'
    | 'Ankle'
    | 'Foot'
  motion?: string
  speed?: number // unloaded shortening speed in rad/s
  parent: string
  child: string
  direction: Vec
  range: [number, number]
  effort: number
  kp: number
  kd: number
  rest: number
}
export const zero = (): Vec => [0, 0, 0]
export const totalMass = (part: Part) =>
  (part.kg ?? 1) + (part.pieces ?? []).reduce((sum, p) => sum + (p.kg ?? 1), 0)
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
export const yaw = (a: Vec, r: number): Vec => [
  Math.cos(r) * a[0] + Math.sin(r) * a[2],
  a[1],
  Math.cos(r) * a[2] - Math.sin(r) * a[0],
]
export function xyz(arr: ArrayLike<number>, i: number): Vec {
  return [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]]
}
export const centre = (b: Box): Vec => [b.x, b.y + b.height / 2, b.z]
export const dims = (b: Box): Vec => [b.width, b.height, b.depth]
export const metres = {
  pelvis: 0.977,
  upper: 0.259,
  forearm: 0.241,
  shoulder: 0.145,
  thigh: 0.456,
  shin: 0.444,
  ankle: 0.081,
}
