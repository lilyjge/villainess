// A camera pass can be repeated or scrubbed without re-running decisions.
// Save the tick a routine first changes the world, plus sparse seek points.
// Between them only the ordinary World clock advances.
import type { Tape } from './tape.ts'
import { Rounds } from './rounds.ts'
import { profiles, type Person, type Setting } from '../content/setting.ts'
import { cast } from './room.ts'
import { hz } from '../world/types.ts'

export function recordRoutines(
  seconds: number,
  residents: Person[] = cast,
  seed = 109,
  setting?: Setting,
): Tape {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600)
    throw Error('Expected 1 to 600 preview seconds')
  const run = new Rounds(residents, seed, setting)
  const { world } = run
  const s = world.state
  const frames = [structuredClone(s)]
  const turns: Tape['turns'] = []
  const limit = hz * seconds
  const capture = (changed: boolean) => {
    if (changed || s.tick - frames.at(-1)!.tick >= 2 * hz || s.tick === limit)
      frames.push(structuredClone(s))
    for (let j = world.events.length - 1; j >= 0 && world.events[j].tick === s.tick; j--) {
      const e = world.events[j]
      if (e.kind !== 'voice') continue
      const seat = s.people.findIndex((p) => p.id === e.actor)
      turns.push({
        seat,
        tick: e.tick,
        speech: e.voice,
        result: { status: 'finished', spoken: true },
      })
    }
  }
  while (s.tick < limit) run.step(capture)
  return {
    version: 1,
    frames,
    turns,
    cast: profiles(residents),
    setting,
    usage: { model: 'recorded', attempts: 0, images: 0, tokens: 0, retries: 0, unreported: 0 },
  }
}
