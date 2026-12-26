import { World } from '../world/world.ts'
import { torso } from '../world/posture.ts'
import { hear } from '../world/acoustics.ts'
import type { Event, State } from '../world/types.ts'
import type { Tape } from './tape.ts'
import type { Line } from './journal.ts'

// Spectator reconstruction only. Classify each unit at its actual
// delivery tick. Never use the listener's subsequent reply as evidence.
export type Receipt = {
  seat: number
  at: number
  sound: 'words' | 'part' | 'overlap' | 'faint' | 'none'
  text: string
  blocked: number
}

// Read each unit against the pose at its actual sound tick. Streaming
// viewers can request the prefix which has already been simulated.
export function delivered(
  tape: Tape,
  line: Line,
  sound: (s: State, e: Event) => void,
  partial = false,
) {
  if (line.kind === 'contact') return false
  const frames = tape.frames
  const index = frames.findLastIndex((s) => s.tick <= line.tick)
  if (index < 0) return false
  let cursor = index
  let w = new World({ state: frames[index], events: [] })
  w.advance(line.tick - w.state.tick)
  const initial = w.state
  const speaker = initial.people[line.seat]
  if (!speaker) return false
  const actor = speaker.id
  const stop = initial.pacedSpeech ? speaker.speechUntil : line.tick + 1
  const end = frames.at(-1)!.tick
  if (!stop || stop <= line.tick || end <= line.tick || (!partial && stop > end)) return false
  // Legacy speakers emitted a single onset on the command boundary.
  // Their listeners sampled it on the next physical step.
  if (!initial.pacedSpeech) {
    const e: Event = {
      tick: line.tick,
      actor,
      kind: 'voice',
      voice: { volume: line.kind, text: line.words },
      at: torso(speaker, 1.53),
    }
    w.step()
    sound(w.state, e)
  } else {
    if (!speaker.utterance) return false
    while (w.state.tick < Math.min(stop, end)) {
      if (frames[cursor + 1]?.tick === w.state.tick)
        w = new World({ state: frames[++cursor], events: [] })
      const before = w.events.length
      w.step()
      for (let i = before; i < w.events.length; i++) {
        const e = w.events[i]
        if (e.actor === actor && e.kind === 'word') sound(w.state, e)
      }
    }
  }
  return stop <= end
}

export function audience(tape: Tape, line: Line): Receipt[] | undefined {
  if (line.kind === 'contact') return
  const results = tape.cast
    .map((_, i) => ({
      seat: i,
      at: line.tick,
      words: [] as (string | null)[],
      heard: 0,
      blocked: 0,
    }))
    .filter(({ seat }) => seat !== line.seat)
  function sound(s: State, e: Event) {
    for (const row of results) {
      const cue = hear(s, s.people[row.seat], e)
      row.words.push(cue?.words ?? null)
      if (cue) {
        if (row.heard === 0) row.at = e.tick
        row.heard++
        if (cue.masked) row.blocked++
      }
    }
  }
  if (!delivered(tape, line, sound)) return
  return results.map(({ seat, at, words, heard, blocked }) => {
    const text = words
      .map((t, i) => t ?? (i === 0 || words[i - 1] != null ? ' … ' : ''))
      .join('')
      .trim()
    const count = words.filter((w) => w != null).length
    const sound = count
      ? count === words.length
        ? 'words'
        : 'part'
      : blocked
        ? 'overlap'
        : heard
          ? 'faint'
          : 'none'
    return { seat, at, text: count ? text : '', sound, blocked }
  })
}
