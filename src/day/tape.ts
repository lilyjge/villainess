import type { State, Voice } from '../world/types.ts'
import { World } from '../world/world.ts'
import type { Resident } from './room.ts'

export type Turn = {
  seat: number
  tick: number
  opened?: number
  speech?: Voice
  action?: { action: string; place?: string }
  thought?: string
  notes?: { aim: string; text: string; state: string }[]
  image?: { png: string; tick: number }
  result: { status: string; motion?: string }
}
export type Tape = {
  version: 1
  cast: Resident[]
  frames: State[]
  turns: Turn[]
  usage: {
    attempts: number
    images: number
    tokens: number
    retries: number
    model: string
    unreported: number
  }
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
  for (const turn of t.turns)
    if (
      !t.cast[turn.seat] ||
      turn.tick > previous ||
      turn.tick < 0 ||
      (turn.image && !turn.image.png.startsWith('data:image/png;base64,'))
    )
      throw Error('Invalid turn')
  return t
}

// Restore the most recent authoritative boundary, then integrate only the
// silent ticks. A seek never reissues a model action or interpolates ownership.
export class Replay {
  private world: World
  private cursor = 0
  readonly tape: Tape
  constructor(tape: Tape) {
    this.tape = readTape(tape)
    this.world = new World({ state: tape.frames[0], events: [] })
  }
  get end() {
    return this.tape.frames.at(-1)!.tick
  }
  at(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick > this.end) throw Error('Outside recording')
    const frames = this.tape.frames
    if (tick < this.world.state.tick || frames[this.cursor + 1]?.tick <= tick) {
      this.cursor = frames.length - 1
      while (frames[this.cursor].tick > tick) this.cursor--
      this.world = new World({ state: frames[this.cursor], events: [] })
    }
    this.world.advance(tick - this.world.state.tick)
    return this.world.state
  }
}
