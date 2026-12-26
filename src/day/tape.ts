import type { FacingCue } from '../perception/front.ts'
import type { ShortMovement } from '../perception/brief-motion.ts'
import type { Event, State, Voice } from '../world/types.ts'
import { patience } from '../world/turns.ts'
import { World } from '../world/world.ts'
import type { RecentStop } from '../agent/visits.ts'
import { profiles, type Person as Profile, type Setting } from '../content/setting.ts'
export { profiles, type Profile }

type Origin = { kind: string; tick?: number; speaker?: string }
export type Belief = {
  ref: string
  about: 'another person' | 'myself' | 'situation'
  claim: string
  confidence: 'possible' | 'likely' | 'unlikely' | 'withdrawn'
  revises: string | null
  origin?: Origin | null
}
const isBelief = (b: Belief, now: number) =>
  typeof b.ref === 'string' &&
  typeof b.claim === 'string' &&
  b.claim.length > 0 &&
  b.claim.length <= 180 &&
  ['another person', 'myself', 'situation'].includes(b.about) &&
  ['possible', 'likely', 'unlikely', 'withdrawn'].includes(b.confidence) &&
  (b.revises === null || typeof b.revises === 'string') &&
  (b.origin?.tick == null || (Number.isSafeInteger(b.origin.tick) && b.origin.tick <= now))

type Clause = { tick: number; ref: string; words: string }

function validSequence(parts: Clause[], tick: number, now: number) {
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 3) return false
  const limit = Math.min(tick + 240, now)
  const seen = new Set()
  for (const part of parts) {
    if (
      !part ||
      !Number.isSafeInteger(part.tick) ||
      part.tick <= tick ||
      part.tick > limit ||
      typeof part.ref !== 'string' ||
      !/^sense:[1-9][0-9]*$/.test(part.ref) ||
      seen.has(part.ref) ||
      typeof part.words !== 'string' ||
      !part.words.trim() ||
      part.words.length > 440
    )
      return false
    tick = part.tick
    seen.add(part.ref)
  }
  return true
}

type Reminder = {
  tick: number
  reason: 'cue' | 'recent' | 'maintained' | 'voice' | 'view' | 'topic' | 'goal' | 'adjacent'
} & (
  | ({ kind: 'belief' } & Belief)
  | { kind: 'sight'; ref: string; picture?: string; cue?: string }
  | { kind: 'hearing'; words: string; speaker?: string; continuation?: Clause[] }
  | { kind: 'output'; words: string; ref: string }
  | {
      kind: 'note'
      aim: string
      state: string
      text: string
      origin?: Origin | null
    }
)
function validReminder(e: Reminder, now: number, focus: Reminder[]) {
  if (!e || !Number.isSafeInteger(e.tick) || e.tick < 0 || e.tick > now) return false
  switch (e.kind) {
    case 'output':
      return (
        typeof e.words === 'string' &&
        !!e.words.trim() &&
        e.words.length <= 220 &&
        typeof e.ref === 'string' &&
        /^turn:[1-9][0-9]*$/.test(e.ref) &&
        ['topic', 'goal'].includes(e.reason)
      )
    case 'hearing':
      return (
        typeof e.words === 'string' &&
        (e.continuation === undefined || validSequence(e.continuation, e.tick, now)) &&
        (e.reason !== 'adjacent' ||
          focus.some(
            (other) =>
              other?.kind === 'output' && other.tick < e.tick && e.tick - other.tick <= 360,
          ))
      )
    case 'sight':
      return (
        typeof e.ref === 'string' &&
        /^frame:[1-9][0-9]*$/.test(e.ref) &&
        e.reason === 'view' &&
        (e.cue == null || (typeof e.cue === 'string' && e.cue.length <= 100)) &&
        (e.picture == null ||
          (typeof e.picture === 'string' && e.picture.startsWith('data:image/png;base64,')))
      )
    case 'belief':
      return isBelief(e, e.tick)
    case 'note':
      return typeof e.aim === 'string'
    default:
      return false
  }
}

function validMotion(m: ShortMovement, now: number) {
  return (
    !!m &&
    [m.start, m.peak, m.tick].every(Number.isSafeInteger) &&
    m.start >= 0 &&
    m.start < m.peak &&
    m.peak < m.tick &&
    m.tick <= now &&
    m.tick - m.start <= 70 &&
    now - m.tick <= 360 &&
    ['down and back', 'side to side'].includes(m.pattern) &&
    ['ahead', 'ahead left', 'ahead right'].includes(m.where)
  )
}
type HandFeedback = {
  hand: 'left' | 'right'
  expected: 'empty' | 'loaded'
  felt: 'empty' | 'loaded'
}
function validFeedback(grip: HandFeedback) {
  return (
    grip &&
    (grip.hand === 'left' || grip.hand === 'right') &&
    ['empty', 'loaded'].includes(grip.expected) &&
    ['empty', 'loaded'].includes(grip.felt)
  )
}
function validPrediction(grip: NonNullable<Turn['prediction']>) {
  if (!validFeedback(grip)) return false
  const other = grip.receiving
  if (
    other !== undefined &&
    (!validFeedback(other) ||
      grip.hand === other.hand ||
      grip.expected !== 'empty' ||
      other.expected !== 'loaded')
  )
    return false
  const same = grip.expected === grip.felt && (!other || other.expected === other.felt)
  return grip.comparison === 'pending' || grip.comparison === (same ? 'consistent' : 'unexpected')
}

export type Turn = {
  seat: number
  tick: number
  opened?: number
  speech?: Voice
  action?: { action: string; place?: string; sequence?: { action: string }[]; retrace?: number }
  thought?: string
  briefMotion?: ShortMovement
  possibleFrontalView?: FacingCue
  possibleAddress?: { heardAt: number; bearing: 'left' | 'right' | 'ahead' | 'behind' }
  recentStops?: RecentStop[]
  routeReason?:
    'rest' | 'preferred' | 'explore' | 'return' | 'stay' | 'resume' | 'company' | 'quiet'
  dialogue?: { tick: number; words?: string; speaker?: string; similarVoiceAt?: number }[]
  notes?: { aim: string; text: string; state: string }[]
  focus?: Reminder[]
  belief?: Belief & { basis: string }
  prediction?:
    | (HandFeedback & {
        receiving?: HandFeedback
        comparison: 'consistent' | 'pending' | 'unexpected'
      })
    | null
  image?: { png: string; tick: number }
  earlierImage?: { png: string; tick: number }
  result: {
    status: string
    motion?: string
    spoken?: boolean
    prepared?: boolean
    spokeAt?: number
  }
}
type Counts = {
  attempts: number
  retries: number
  images: number
  tokens: number
}
// The local stream publishes the original turn once. Complete its voice
// only when a later, authoritative frame starts this resident's mouth.
export function vocalOnsets(turns: Turn[], frame: State) {
  if (!frame.turnTaking) return
  for (const [seat, p] of frame.people.entries()) {
    if (p.speechFrom !== frame.tick || !p.utterance) continue
    const t = turns.findLast((t) => t.seat === seat)
    if (t && t.tick < frame.tick && t.result.prepared && !t.result.spoken)
      t.result = { ...t.result, spoken: true, spokeAt: frame.tick }
  }
}
export type Tape = {
  version: 1
  title?: string
  local?: boolean
  setting?: Setting
  cast: Profile[]
  frames: State[]
  turns: Turn[]
  usage: {
    attempts: number
    images: number
    tokens: number
    retries: number
    model: string
    unreported: number
    targetTokens?: number
    reservedTokens?: number
    inputTokens?: number
    outputTokens?: number
    medianMs?: number
    p90Ms?: number
    checks?: Counts
    residents?: (Counts & { seat: number; openings: number; followups: number })[]
  }
  reason?: string
}

export function readTape(t: Tape) {
  if (
    t?.version !== 1 ||
    !t.usage ||
    !Array.isArray(t.cast) ||
    !Array.isArray(t.turns) ||
    !Array.isArray(t.frames) ||
    (t.frames[0]?.tick !== 0 && (t.local !== true || t.usage.model !== 'recorded')) ||
    !(t.frames[0]?.tick >= 0) ||
    t.cast.length < 1 ||
    t.cast.length > 5
  )
    throw Error('Choose a day.json court recording.')
  profiles(t.cast)
  const clean = (record: Counts) =>
    record &&
    [record.attempts, record.images, record.tokens, record.retries].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  const u = t.usage
  if (
    (u.model && u.model !== 'recorded' && !clean(u)) ||
    (u.targetTokens !== undefined &&
      (!Number.isSafeInteger(u.targetTokens) || u.targetTokens < 10000)) ||
    (u.reservedTokens !== undefined &&
      (!Number.isSafeInteger(u.reservedTokens) || u.reservedTokens < 0)) ||
    (u.checks && !clean(u.checks)) ||
    (u.residents &&
      (!Array.isArray(u.residents) ||
        u.residents.some(
          (r) =>
            !clean(r) ||
            !Number.isInteger(r.seat) ||
            !t.cast[r.seat] ||
            !Number.isSafeInteger(r.followups) ||
            r.followups < 0,
        )))
  )
    throw Error('Invalid usage report')
  let previous = t.frames[0].tick - 1
  for (const frame of t.frames) {
    if (
      !Number.isSafeInteger(frame.tick) ||
      frame.tick <= previous ||
      frame.tick - previous > 120 ||
      frame.people.length !== t.cast.length ||
      (!frame.westRooms && !frame.floor) ||
      JSON.stringify(frame.floor) !== JSON.stringify(t.frames[0].floor)
    )
      throw Error('Inconsistent court recording')
    previous = frame.tick
    new World({ state: frame, events: [] })
  }
  let last = t.frames[0].tick
  for (const turn of t.turns) {
    if (
      !Number.isSafeInteger(turn.seat) ||
      !t.cast[turn.seat] ||
      !Number.isSafeInteger(turn.tick) ||
      turn.tick > previous ||
      turn.tick < last ||
      (turn.speech && typeof turn.speech.text !== 'string') ||
      (turn.result?.spokeAt !== undefined &&
        (!turn.speech ||
          !turn.result.spoken ||
          !turn.result.prepared ||
          !Number.isSafeInteger(turn.result.spokeAt) ||
          turn.result.spokeAt <= turn.tick ||
          turn.result.spokeAt > previous ||
          turn.result.spokeAt - turn.tick > patience)) ||
      (turn.notes && !Array.isArray(turn.notes)) ||
      (turn.briefMotion !== undefined &&
        !validMotion(turn.briefMotion, turn.opened ?? turn.tick)) ||
      (turn.possibleFrontalView !== undefined &&
        (!turn.possibleFrontalView ||
          !Number.isSafeInteger(turn.possibleFrontalView.tick) ||
          turn.possibleFrontalView.tick < 0 ||
          turn.possibleFrontalView.tick > (turn.opened ?? turn.tick) ||
          (turn.opened ?? turn.tick) - turn.possibleFrontalView.tick > 90 ||
          !['ahead', 'ahead left', 'ahead right'].includes(turn.possibleFrontalView.where))) ||
      (turn.possibleAddress !== undefined &&
        (!turn.possibleAddress ||
          !Number.isSafeInteger(turn.possibleAddress.heardAt) ||
          turn.possibleAddress.heardAt < 0 ||
          turn.possibleAddress.heardAt > (turn.opened ?? turn.tick) ||
          !['left', 'right', 'ahead', 'behind'].includes(turn.possibleAddress.bearing))) ||
      (turn.recentStops !== undefined &&
        (!Array.isArray(turn.recentStops) ||
          turn.recentStops.length > 3 ||
          turn.recentStops.some(
            (s) =>
              !s ||
              typeof s.place !== 'string' ||
              !s.place.trim() ||
              !Number.isSafeInteger(s.tick) ||
              s.tick < 0 ||
              s.tick > (turn.opened ?? turn.tick) ||
              (s.heardSpeech !== undefined &&
                (!s.heardSpeech ||
                  !Number.isSafeInteger(s.heardSpeech.tick) ||
                  s.heardSpeech.tick < 0 ||
                  s.heardSpeech.tick > s.tick ||
                  (s.heardSpeech.speaker !== undefined &&
                    (typeof s.heardSpeech.speaker !== 'string' ||
                      !s.heardSpeech.speaker.trim() ||
                      s.heardSpeech.speaker.length > 50)))),
          ))) ||
      (turn.routeReason !== undefined &&
        (!turn.action?.place ||
          ![
            'rest',
            'preferred',
            'explore',
            'return',
            'stay',
            'resume',
            'company',
            'quiet',
          ].includes(turn.routeReason))) ||
      (turn.action?.action === 'sequence' &&
        (!Array.isArray(turn.action.sequence) ||
          turn.action.sequence.length < 2 ||
          turn.action.sequence.length > 3 ||
          turn.action.sequence.some(
            (s) => typeof s?.action !== 'string' || s.action === 'sequence',
          ))) ||
      (turn.prediction != null && !validPrediction(turn.prediction)) ||
      (turn.belief && !isBelief(turn.belief, turn.tick)) ||
      (turn.focus &&
        (!Array.isArray(turn.focus) ||
          turn.focus.some((e) => !validReminder(e, turn.opened ?? turn.tick, turn.focus!)))) ||
      (turn.earlierImage &&
        (!turn.image ||
          !Number.isSafeInteger(turn.earlierImage.tick) ||
          turn.earlierImage.tick < 0 ||
          turn.earlierImage.tick >= turn.image.tick ||
          !turn.earlierImage.png?.startsWith('data:image/png;base64,'))) ||
      (turn.image && !turn.image.png.startsWith('data:image/png;base64,'))
    )
      throw Error('Invalid turn')
    last = turn.tick
  }
  return t
}

// Restore the most recent authoritative boundary, then integrate only the
// silent ticks. A seek never reissues a model action or interpolates ownership.
export class Replay {
  private world: World
  private boundary: State
  private cursor = 0
  readonly tape: Tape
  constructor(tape: Tape) {
    this.tape = readTape(tape)
    this.boundary = tape.frames[0]
    this.world = new World({ state: this.boundary, events: [] })
  }
  get start() {
    return this.tape.frames[0].tick
  }
  get end() {
    return this.tape.frames.at(-1)!.tick
  }
  // Observe events only along an actual forward playback interval.
  // Step into each boundary before loading its authoritative state. A
  // seek uses at() directly and cannot sound any skipped contact.
  playTo(tick: number, sample: (s: State, events: Event[]) => void) {
    if (tick <= this.world.state.tick || tick > this.end || !Number.isSafeInteger(tick))
      return this.at(tick)
    this.at(this.world.state.tick)
    while (this.world.state.tick < tick) {
      this.world.step()
      sample(this.world.state, this.world.events)
      this.at(this.world.state.tick)
    }
    return this.world.state
  }
  at(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < this.start || tick > this.end)
      throw Error('Outside recording')
    const frames = this.tape.frames
    // A live reply can replace the last boundary before the next tick.
    if (
      frames[this.cursor] !== this.boundary ||
      tick < this.world.state.tick ||
      frames[this.cursor + 1]?.tick <= tick
    ) {
      // Find the last frame at or before this tick. Stepping forward by
      // one boundary is common enough to avoid a search.
      let low = 0,
        high = frames.length
      if (frames[this.cursor]?.tick <= tick) {
        low = this.cursor
        if (frames[low + 1]?.tick <= tick) low++
        if (!frames[low + 1] || frames[low + 1].tick > tick) high = low + 1
      }
      while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2)
        if (frames[mid].tick <= tick) low = mid
        else high = mid
      }
      this.cursor = low
      this.boundary = frames[this.cursor]
      this.world = new World({ state: this.boundary, events: [] })
    }
    this.world.advance(tick - this.world.state.tick)
    return this.world.state
  }
}
