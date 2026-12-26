import type { Sensation } from '../world/effort.ts'
import type { Command, Effect, Touch } from '../world/types.ts'

// These values can cross the boundary into a single character's history.
// No world handles, geometry, camera transforms, event indices or filenames.
export type Image = {
  tick: number
  frame: number
  width: number
  height: number
  png: string
}
export type Sight = Image & {
  sense: 'sight'
  // Small luminance samples of these same pixels, for local change detection.
  luma: number[]
  moving: boolean
}
export type Sound = {
  sense: 'hearing'
  tick: number
  sound: 'voice' | 'step' | 'knock' | 'slide'
  bearing: 'ahead' | 'behind' | 'left' | 'right'
  strength: 'faint' | 'clear' | 'loud'
  words?: string
  masked?: true
  speaker?: string
  // A dated resemblance to an earlier sound in this listener's history.
  similarVoiceAt?: number
  // The previous audible phrase in an uninterrupted stretch of sound.
  continuesAt?: number
}
export type Feeling = { sense: 'touch'; tick: number } & Touch
export type Cold = { sense: 'cold'; tick: number; strength: number }
type Activity = Exclude<Command['action'], 'unsupported'> | 'idle'
export type Self = {
  sense: 'body'
  tick: number
  activity: Activity
  speaking?: boolean
  exertion?: Sensation[]
  head?: 'pitch' | 'yaw' | 'roll'
  step?: { index: number; total: number; pending?: boolean }
  dimensions?: { standingEyeCm: number; reachCm: number; spanMm: number }
  posture?: 'lowering' | 'seated' | 'rising' | 'stooping'
  offering?: { hand: 'left' | 'right'; phase: 'lifting' | 'extended' | 'lowering' }
  hands: Record<'left' | 'right', 'light load' | 'heavy load' | 'empty'>
  last: Effect | null
  paused: { reason: string; unfinished: Activity; last: Effect | null } | null
}
export type Cue = Sound | Feeling | Cold
export type Observation = Sight | Self | Cue

export type Memory = {
  tick: number
  kind: 'observation' | 'testimony' | 'guess' | 'past life'
  source: string
  text: string
  uncertainty: number
}
export type Context = { goal: string; places: string[]; memories: Memory[] }

// Testimony has the listener's time and local voice alias. The witness's
// images, memories and degree of belief cannot be copied by this operation.
export function testimony(heard: Sound, uncertainty: number): Memory | null {
  if (!heard.words) return null
  return {
    tick: heard.tick,
    kind: 'testimony',
    source: heard.speaker ?? 'unfamiliar voice',
    text: heard.words,
    uncertainty,
  }
}
