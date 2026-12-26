import type { Build } from '../core/body.ts'
import type { Alignment } from './alongside.ts'
import type { Inertia } from './inertia.ts'
import type { Brace } from './brace.ts'
import type { Glyph, Lettering, Writing } from './writing.ts'
import type { Correction, Stroke } from '../core/motor.ts'
import type { Work } from './effort.ts'
import type { Footing } from './footing.ts'
import type { Carriage } from './carriage.ts'
import type { HeadRequest, HeadMotion } from './head.ts'
import type { Order, Queued } from './sequence.ts'
import type { Prepared } from './turns.ts'
import type { Ear } from './masking.ts'
import type { SeatPlan } from './seat.ts'
import type { Support } from './posture.ts'
import type { Display, Expression } from './expression.ts'
import type { Point, Rect } from '../core/plan.ts'
import { contact, durations, hz, type Gait } from '../core/gait.ts'

// All deadlines, including contacts and sensor samples, are integer ticks.
export { hz }
export const exchangeTicks = durations.take * hz
// Keep the hand at the contact until a short translation has finished.
export const slideTicks = 40
export const slideLimit = 0.36
export const releaseTicks = Math.round(0.24 * hz)
export const contactTick = Math.ceil(exchangeTicks * contact)
export const lowerOfferTicks = 55
export type XYZ = Point & { y: number }
export type Size = { width: number; depth: number; height: number }
export type Box = XYZ & Size // horizontal centre, y at the bottom
export type Hand = 'left' | 'right'
// Only the bottom item is gripped. The other pieces keep their own
// identity at fixed offsets from its base while the hand keeps it level.
export type Location = { at: XYZ } | { owner: string; hand: Hand; loadOffset?: XYZ }
export type Rotation = XYZ & { w: number }
export type Momentum = {
  velocity: XYZ // metres per second at the centre of mass
  angular: XYZ // radians per second in world space
  quiet: number // consecutive ticks in slow, supported contact
  sounded?: number
}
export type Item = Size & {
  rotation?: Rotation
  momentum?: Momentum
  supportVelocity?: XYZ // m/s at the last tick of static loaded contact
  restitution?: number
  rollingFriction?: number
  id: string
  label: string
  color: number
  shape?: 'cylinder'
  finish?: 'pleated' | 'polished'
  kg: number
  friction?: number // coefficient against the resting surface
  bearingKg?: number // optional load limit on a rigid horizontal top
  marks?: Glyph[] // a flat upper face that can take pigment
  pigment?: { color: number; units: number } // contact at base centre
  grip: number // grip span in metres
  anchor?: XYZ // offset from base centre to the grip
  location: Location
}
export type Chest = Box & { rim: number; angle: number } // hinge on the -Z edge
export type Panel = Box & {
  loss: number
  finish?: 'silk' | 'lattice' | 'plaster' | 'column' | 'sill'
  // A panel on a rail stays solid at its current centre. The earlier
  // pocket door leaves the room when opened.
  open?: boolean
  rail?: { closed: number; opened: number; pull?: number }
}
export type Room = {
  // An explicit floor uses only the supplied partitions and furniture.
  // Omission retains the measured gallery used by existing recordings.
  floor?: Rect
  courtBounds?: Rect
  canopies?: (Point & { bays: number; yaw: number })[]
  // When the west wing is furnished, its partitions replace the solid block.
  westRooms?: boolean | 'screens'
  joinery?: boolean
  responsive?: boolean
  pacedSpeech?: boolean
  voiceMemory?: boolean | 'phrases'
  competingSpeech?: boolean
  turnTaking?: boolean
  socialGaze?: boolean | 'motion'
  passing?: boolean | 'yield' | 'adaptive'
  timedOffers?: boolean
  balanced?: boolean
  planted?: boolean
  momentum?: boolean
  pivots?: boolean
  inertia?: boolean
  interoception?: boolean
  eyeHead?: boolean
  lowReach?: boolean
  leanReach?: boolean
  gatherSleeves?: boolean
  followHand?: boolean
  contactRoutes?: boolean
  carryLoads?: boolean
  loadDynamics?: boolean | 'impacts'
  dynamics?: boolean
  avoidance?: boolean
  coldPerSecond?: number
  tables: Box[]
  cases: Chest[]
  panels: Panel[]
  items: Item[]
}
export type Spawn = Point &
  Build & {
    id: string
    yaw: number
    gaze?: Gaze
    reach?: number
    span?: number
    lift?: number
    voice?: string
    fabric?: number
  }
export type Setup = Room & { people: Spawn[] }
export type Gaze = { yaw: number; pitch: number }
export type Sector = { heading: number; side: -1 | 0 | 1; heard?: number }
export type Voice = { text: string; volume: 'whisper' | 'normal' | 'call' }
export type Utterance = {
  volume: Voice['volume']
  parts: { text: string; tick: number }[]
}
export type Slide = { action: 'slide'; hand: Hand; at: XYZ; delta: Point }
export type Manipulation =
  | Lettering
  | Slide
  | { action: 'offer'; hand: Hand; at: XYZ; holdTicks?: number }
  | {
      action: 'reach' | 'place' | 'open' | 'close' | 'accept'
      hand: Hand
      at: XYZ
    }
export type StrokeCommand =
  | { action: 'release'; side: Hand; power: number }
  | { action: 'strike'; side: Hand; limb: 'hand' | 'foot'; power: number; toward: XYZ }
export type Command =
  | StrokeCommand
  | Manipulation
  | { action: 'sit'; at: XYZ }
  | { action: 'stand' }
  | { action: 'switch'; hand: Hand } // hand currently carrying the load
  | {
      action: 'walk'
      to: Point
      facing?: number
      holdYaw?: number // direct step with travel independent of orientation
      pitch?: number
      allowNear?: boolean
      alongside?: true
      follow?: number // desired distance to the latest visual fixation
      trail?: Point[]
    }
  | { action: 'turn'; yaw: number }
  | { action: 'look'; gaze: Gaze }
  | { action: 'point'; hand: Hand; ticks: number; toward?: XYZ }
  | { action: 'bow'; lowerEyes: boolean }
  | { action: 'speak'; voice: Voice; ticks: number }
  | { action: 'wait'; ticks: number }
  | { action: 'unsupported'; capability: string }

export type Active = {
  order?: Order
  command: Command
  start: number
  committed: boolean
  path: Point[]
  stroke?: Stroke
  bend?: number // requested lowering for this hand motion
  incline?: true // shallow forward reach on planted feet
  seat?: SeatPlan
  blocked: number
  progress?: { remaining: number; tick: number }
  encounters?: Rect[]
  laneUntil?: number
  aside?: { at: Point; yaw: number }
  alignment?: Alignment
  steering?: { until: number; yaw: number; pace: number }
  hinge?: number
  panel?: { index: number; from: number; to: number; at: XYZ; ticks: number }
  handEnd?: number
  shaft?: number
  writing?: Writing
  slide?: { item: string; origin: XYZ; progress: number }
  indication?: XYZ // position of the extended index finger
  change?: Record<Hand, XYZ> // two contact points for a change of hands
  grip?: XYZ
  contactAt?: XYZ // updated hand aim during motion or after touching a moving surface
  correction?: Correction
  released?: number // tick when another hand took the load
}

// The solver, renderer and scheduler use the same plateau and withdrawal.
// An absent hold time reproduces the original exchange for older recordings.
export function handTicks(command: Manipulation, active: Active) {
  if (active.handEnd !== undefined) return active.handEnd
  if (command.action !== 'offer') return exchangeTicks
  if (command.holdTicks === undefined) return 2 * exchangeTicks
  const end =
    active.released === undefined ? contactTick + command.holdTicks : active.released - active.start
  return end + lowerOfferTicks
}
export type Effect = 'grasp' | 'release' | 'contact' | 'arrive' | 'speak'
export type Body = Required<Omit<Spawn, keyof Build>> &
  Build &
  Gait & {
    support?: Support
    expression?: Display
    brace?: Brace
    head?: HeadMotion
    neck?: Gaze
    carriage?: Carriage
    inertia?: Inertia
    feet?: Footing
    work?: Work
    prepared?: Prepared
    heardThrough?: number
    speechFrom?: number
    speechUntil?: number
    utterance?: Utterance
    ear?: Ear
    glance?: {
      start: number
      from: Gaze
      yaw: number
      sector?: Sector
      patch?: XYZ
      passing?: number
      rhythm?: number
      indicated?: number
      sound?: number
      called?: number
    }
    fixation?: {
      until: number
      target: XYZ | Gaze
      hand?: Hand
      motion?: { tick: number; velocity: XYZ; walking?: true }
    }
    steady?: Partial<Record<Hand, XYZ>> // last achieved grip for a swept load
    revision: number
    active: Active | null
    bend?: number // current depth shared by sensors, contacts and rig
    recovery?: { tick: number; active: Active; bend?: number }
    queue: Queued[]
    paused: {
      remaining: Queued[]
      reason: string
      last: Effect | null
    } | null
    last: Effect | null
    cold: number
  }
export type State = Room & { tick: number; life: number; people: Body[] }
export type Touch = {
  site: 'left hand' | 'right hand' | 'left cuff' | 'right cuff' | 'feet' | 'legs' | 'torso' | 'head'
  direction: 'down' | 'outward' | 'inward' | 'against'
  strength: number
}
export type Failure =
  | 'blocked path'
  | 'out of reach'
  | 'occupied'
  | 'empty hand'
  | 'blocked motion'
  | 'no support'
  | 'miss'
  | 'grip'
  | 'obstruction'
  | 'no offer'

export type Change =
  | { kind: 'start'; command: Command }
  | { kind: 'finish' | 'pause' | 'resume' | 'cancel' }
  | { kind: 'move'; to: Point; yaw: number }
  | { kind: 'gaze'; gaze: Gaze }
  | { kind: 'expression'; face: Expression }
  | { kind: 'gesture'; head: HeadRequest }
  | {
      kind: 'transfer'
      item: string
      from: Location
      to: Location
      via?: string
      release?: 'drop' | 'toss' | 'slip'
    }
  | { kind: 'shift'; item: string; from: { at: XYZ }; to: { at: XYZ }; first: boolean }
  | { kind: 'mark'; item: string; glyph: Glyph; first: boolean }
  | { kind: 'lid'; angle: number; at: XYZ }
  | { kind: 'panel'; from: XYZ; to: XYZ; at: XYZ }
  | { kind: 'door'; open: boolean; at: XYZ }
  | { kind: 'impact'; item: string; at: XYZ; impulse: number }
  | { kind: 'noise'; sound: 'step' | 'knock' | 'slide'; at: XYZ; level?: number }
  | { kind: 'voice'; voice: Voice; at: XYZ }
  | { kind: 'word'; voice: Voice; at: XYZ; maskedFor?: string[] }
  | { kind: 'touch'; touch: Touch }
  | { kind: 'fail'; why: Failure }
  | { kind: 'gap'; capability: string }
export type Event = Change & { actor: string; tick: number }
export type Emit = (body: Body, change: Change) => void
