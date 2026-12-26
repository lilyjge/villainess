// A resident's local example. Only movements exposed to the player and
// small samples from this person's own picture can appear here. There is
// no general command deserializer or world-space targeting in a lesson.
import { validCue, type Cue } from '../perception/cue.ts'
import { slideLimit, type Hand, type Voice } from '../world/types.ts'
import { validLine } from '../world/writing.ts'

export type Aimed =
  | { action: 'walk' | 'look' }
  | { action: 'sit' }
  | { action: 'approach'; shortOf: number }
  | { action: 'point'; hand: Hand }
  | { action: 'reach' | 'place' | 'open' | 'close' | 'accept'; hand: Hand }
  | { action: 'strike'; side: Hand; limb: 'foot' | 'hand'; power: number }
  | { action: 'slide'; hand: Hand; shift: [number, number] }
  | { action: 'write'; hand: Hand; text: string; size: number }

export type Movement =
  | { action: 'walk'; place: string }
  | { action: 'step'; left: number; forward: number }
  | { action: 'turn'; by: number }
  | { action: 'look'; yaw: number; pitch: number }
  | { action: 'bow' | 'nod' | 'shake' | 'smile' | 'stand' | 'wait' }
  | { action: 'offer' | 'switch'; hand: Hand }
  | { action: 'release'; side: Hand; power: number }
  | { action: 'speak'; speech: Voice }

export type LessonStep =
  { move: Movement } | { target: Aimed; cue: Cue; yaw: number; pitch: number }
export type Lesson = LessonStep[]
export const maxSteps = 16

const only = (o: object, count: number) =>
  !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === count
const hand = (h: Hand) => h === 'left' || h === 'right'
const within = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max
function aimed(a: Aimed) {
  if (!a) return false
  switch (a.action) {
    case 'walk':
    case 'look':
    case 'sit':
      return only(a, 1)
    case 'approach':
      return only(a, 2) && within(a.shortOf, 0.4, 3)
    case 'point':
    case 'reach':
    case 'place':
    case 'open':
    case 'close':
    case 'accept':
      return only(a, 2) && hand(a.hand)
    case 'strike':
      return (
        only(a, 4) &&
        hand(a.side) &&
        (a.limb === 'foot' || a.limb === 'hand') &&
        within(a.power, 0, 1)
      )
    case 'slide':
      return (
        only(a, 3) &&
        hand(a.hand) &&
        Array.isArray(a.shift) &&
        a.shift.length === 2 &&
        a.shift.every(Number.isFinite) &&
        within(Math.hypot(...a.shift), 0.001, slideLimit)
      )
    case 'write':
      return only(a, 4) && hand(a.hand) && validLine(a)
    default:
      return false
  }
}
function movement(a: Movement) {
  if (!a) return false
  switch (a.action) {
    case 'walk':
      return only(a, 2) && typeof a.place === 'string' && !!a.place.trim() && a.place.length <= 100
    case 'step':
      return (
        only(a, 3) &&
        Number.isFinite(a.left) &&
        Number.isFinite(a.forward) &&
        within(Math.hypot(a.left, a.forward), 0.001, 1.5)
      )
    case 'turn':
      return only(a, 2) && within(a.by, -Math.PI, Math.PI)
    case 'look':
      return only(a, 3) && within(a.yaw, -1.25, 1.25) && within(a.pitch, -0.85, 1.35)
    case 'bow':
    case 'nod':
    case 'shake':
    case 'stand':
    case 'smile':
    case 'wait':
      return only(a, 1)
    case 'offer':
    case 'switch':
      return only(a, 2) && hand(a.hand)
    case 'release':
      return only(a, 3) && hand(a.side) && within(a.power, 0, 1)
    case 'speak':
      return (
        only(a, 2) &&
        only(a.speech, 2) &&
        ['whisper', 'normal', 'call'].includes(a.speech.volume) &&
        typeof a.speech.text === 'string' &&
        !!a.speech.text.trim() &&
        a.speech.text.length <= 220
      )
    default:
      return false
  }
}
function validStep(s: LessonStep) {
  if (!s || typeof s !== 'object') return false
  return 'move' in s
    ? only(s, 1) && movement(s.move)
    : only(s, 4) &&
        aimed(s.target) &&
        validCue(s.cue) &&
        within(s.yaw, -1.25, 1.25) &&
        within(s.pitch, -0.85, 1.35)
}
export function lesson(data: Lesson) {
  if (
    !Array.isArray(data) ||
    data.length < 1 ||
    data.length > maxSteps ||
    !Array.from(data).every(validStep)
  )
    throw Error('Choose a local demonstration of 1 to ' + maxSteps + ' movements.')
  return structuredClone(data)
}
export function describeStep(step: LessonStep) {
  if ('target' in step) {
    const t = step.target
    if (t.action === 'strike')
      return (t.limb === 'foot' ? 'Kick' : 'Tap') + ' · ' + t.side + ' ' + t.limb
    if (t.action === 'reach' || t.action === 'place')
      return (t.action === 'reach' ? 'Pick up' : 'Set down') + ' · ' + t.hand
    if (t.action === 'write') return 'write “' + t.text + '”'
    return t.action + ('hand' in t ? ' · ' + t.hand : '')
  }
  const a = step.move
  if (a.action === 'walk') return a.place
  if (a.action === 'release')
    return (!a.power ? 'Let go' : a.power < 0.5 ? 'Toss' : 'Throw') + ' · ' + a.side
  if (a.action === 'step')
    return (
      'Step ' + (a.left > 0 ? 'left' : a.left < 0 ? 'right' : a.forward > 0 ? 'forward' : 'back')
    )
  if (a.action === 'turn')
    return Math.abs(a.by) === Math.PI ? 'Turn around' : 'Turn ' + (a.by > 0 ? 'left' : 'right')
  if (a.action === 'wait') return 'Wait two seconds'
  if (a.action === 'speak') return a.speech.volume + ' · “' + a.speech.text + '”'
  return a.action
}
