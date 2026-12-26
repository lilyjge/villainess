// Keep boundaries where a controller actually changes the world. Between
// them, a spectator can scrub by stepping only the World clock.
import type { Tape, Turn } from './tape.ts'
import { Rounds } from './rounds.ts'
import { profiles, type Person, type Setting } from '../content/setting.ts'
import { cast } from './room.ts'
import { hz, type State } from '../world/types.ts'

export class LocalLog {
  private run: Rounds
  private history: State[] = []
  private turns: Turn[] = []
  private duration: number
  constructor(run: Rounds, seconds = 600) {
    if (!Number.isInteger(seconds) || seconds < 2 || seconds > 600)
      throw Error('Invalid local recording duration')
    this.duration = hz * seconds
    this.run = run
    this.boundary()
  }
  // Two inputs from the spectator can arrive between the same two ticks.
  // Only the final physical state is authoritative at this boundary.
  private boundary() {
    const state = this.run.world.state
    if (this.history.at(-1)?.tick === state.tick) this.history.pop()
    this.history.push(structuredClone(state))
    // Keep the closest preceding checkpoint. The first saved speech
    // begins at or after that point, never halfway through an utterance.
    const oldest = state.tick - this.duration
    while (this.history[1]?.tick <= oldest) this.history.shift()
    const start = this.history[0].tick
    while (this.turns[0]?.tick < start) this.turns.shift()
  }
  input(turn?: Turn) {
    if (turn) this.turns.push(structuredClone(turn))
    this.boundary()
  }
  capture = (changed: boolean) => {
    const { events, state: s } = this.run.world
    if (changed || s.tick - this.history.at(-1)!.tick >= 2 * hz) this.boundary()
    for (let j = events.length - 1; j >= 0 && events[j].tick === s.tick; j--) {
      const e = events[j]
      if (e.kind !== 'voice') continue
      const seat = s.people.findIndex((p) => p.id === e.actor)
      this.turns.push({
        seat,
        tick: e.tick,
        speech: e.voice,
        result: { status: 'finished', spoken: true },
      })
    }
  }
  export(residents: Person[], setting?: Setting, local = true): Tape {
    this.boundary()
    const first = this.history[0]
    // A saved excerpt can begin in the middle of paced speech. Preserve
    // just the still sounding suffix, with the actual unit schedule in the
    // body. A new speaker onset at this boundary already has its own turn.
    const carry: Turn[] = []
    for (const [seat, p] of first.people.entries()) {
      if (
        !p.utterance ||
        this.turns.some((t) => t.tick === first.tick && t.seat === seat && t.speech)
      )
        continue
      const { volume, parts } = p.utterance
      carry.push({
        seat,
        tick: first.tick,
        speech: { volume, text: parts.map((u) => u.text).join('') },
        result: { status: 'finished', spoken: true },
      })
    }
    return {
      version: 1,
      ...(local ? { local: true, title: setting?.title ?? 'A day at court' } : {}),
      frames: this.history.slice(),
      turns: [...carry, ...this.turns],
      cast: profiles(residents),
      setting,
      usage: { model: 'recorded', attempts: 0, images: 0, tokens: 0, retries: 0, unreported: 0 },
    }
  }
}

export function recordRoutines(
  seconds: number,
  residents: Person[] = cast,
  seed = 109,
  setting?: Setting,
): Tape {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600)
    throw Error('Expected 1 to 600 preview seconds')
  const run = new Rounds(residents, seed, setting)
  const log = new LocalLog(run)
  while (run.world.state.tick < hz * seconds) run.step(log.capture)
  return log.export(residents, setting, false)
}
