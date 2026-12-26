import type { State, Voice } from '../world/types.ts'
import { World } from '../world/world.ts'
import type { Resident } from './room.ts'

export type Profile = Pick<Resident, 'role' | 'identity' | 'goal'>

export function profiles(data: Profile[]): Profile[] {
  if (!Array.isArray(data) || data.length < 1 || data.length > 5)
    throw Error('Expected one to five residents.')
  return data.map(({ role, identity, goal }) => {
    if (
      [role, identity, goal].some((s) => typeof s !== 'string' || !s.trim() || s.length > 900) ||
      role.length > 50
    )
      throw Error('Expected a short role, background and goal.')
    return { role, identity, goal }
  })
}

type Reminder = {
  tick: number
  reason: 'cue' | 'recent' | 'maintained'
} & (
  | { kind: 'hearing'; words: string; speaker?: string }
  | {
      kind: 'note'
      aim: string
      state: string
      text: string
      origin?: { kind: string; tick?: number; speaker?: string } | null
    }
)
export type Turn = {
  seat: number
  tick: number
  opened?: number
  speech?: Voice
  action?: { action: string; place?: string }
  thought?: string
  dialogue?: { tick: number; words?: string; speaker?: string }[]
  notes?: { aim: string; text: string; state: string }[]
  focus?: Reminder[]
  prediction?: {
    hand: 'left' | 'right'
    expected: 'empty' | 'loaded'
    felt: 'empty' | 'loaded'
    comparison: 'consistent' | 'pending' | 'unexpected'
  } | null
  image?: { png: string; tick: number }
  result: { status: string; motion?: string; spoken?: boolean }
}
export type Tape = {
  version: 1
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
    inputTokens?: number
    outputTokens?: number
    medianMs?: number
    p90Ms?: number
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
    t.frames[0]?.tick !== 0 ||
    t.cast.length < 1 ||
    t.cast.length > 5
  )
    throw Error('Choose a day.json court recording.')
  profiles(t.cast)
  let previous = -1
  for (const frame of t.frames) {
    if (
      !Number.isSafeInteger(frame.tick) ||
      frame.tick <= previous ||
      frame.tick - previous > 120 ||
      frame.people.length !== t.cast.length ||
      !frame.westRooms
    )
      throw Error('Inconsistent court recording')
    previous = frame.tick
    new World({ state: frame, events: [] })
  }
  let last = 0
  for (const turn of t.turns) {
    if (
      !Number.isSafeInteger(turn.seat) ||
      !t.cast[turn.seat] ||
      !Number.isSafeInteger(turn.tick) ||
      turn.tick > previous ||
      turn.tick < last ||
      (turn.speech && typeof turn.speech.text !== 'string') ||
      (turn.notes && !Array.isArray(turn.notes)) ||
      (turn.focus &&
        (!Array.isArray(turn.focus) ||
          turn.focus.some(
            (e) =>
              !e ||
              !Number.isSafeInteger(e.tick) ||
              e.tick > (turn.opened ?? turn.tick) ||
              (e.kind === 'hearing'
                ? typeof e.words !== 'string'
                : e.kind !== 'note' || typeof e.aim !== 'string'),
          ))) ||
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
  get end() {
    return this.tape.frames.at(-1)!.tick
  }
  at(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick > this.end) throw Error('Outside recording')
    const frames = this.tape.frames
    // A live reply can replace the last boundary before the next tick.
    if (
      frames[this.cursor] !== this.boundary ||
      tick < this.world.state.tick ||
      frames[this.cursor + 1]?.tick <= tick
    ) {
      this.cursor = frames.length - 1
      while (frames[this.cursor].tick > tick) this.cursor--
      this.boundary = frames[this.cursor]
      this.world = new World({ state: this.boundary, events: [] })
    }
    this.world.advance(tick - this.world.state.tick)
    return this.world.state
  }
}
