import { delivered } from './audience.ts'
import { speakingTime } from './journal.ts'
import { hear, articulate } from '../world/acoustics.ts'
import type { Event, State } from '../world/types.ts'
import type { Profile, Tape, Turn } from './tape.ts'

type Word = { label: string; words?: string; masked?: boolean }
type Unit = { at: number; listeners: (Word | null)[] }
type HeardLine = { end: number; units: Unit[]; through: number }
export type Caption = { label: string; text: string }
const hold = 146

// Never print a name or colour code supplied by the spectator roster
// unless the listener recognized this voice. A gap carries no word count.
function caption(units: Unit[], seat: number, now: number): Caption | undefined {
  let label = '',
    text = '',
    last = -Infinity,
    gap = false,
    masked = false
  for (const u of units) {
    if (u.at > now) break
    const heard = u.listeners[seat]
    if (heard) {
      if (!label || heard.words) label = heard.label
      masked ||= !!heard.masked
      last = u.at
    }
    if (!heard?.words) {
      gap = true
      continue
    }
    if (gap && text) text += ' … '
    text += heard.words
    gap = false
  }
  if (!label || now - last > hold) return
  return { label, text: text.trim() || (masked ? '[Voices overlap]' : '[Faint voice]') }
}

// Separate replay commentary from what each camera can hear. No model
// requests or access to private thoughts are needed for playback or seek.
export class Listener {
  private tape?: Tape
  private known: Map<string, string>[]
  private recent = new Map<string, HeardLine>()
  private cache = new WeakMap<Turn, HeardLine>()
  constructor(residents: Profile[], state: State, tape?: Tape) {
    this.tape = tape
    this.known = residents.map((r) => {
      const map = new Map<string, string>()
      state.people.forEach((p, i) => {
        if (p.voice && (!r.familiar || r.familiar.includes(i))) map.set(p.voice, residents[i].role)
      })
      return map
    })
  }

  private sample(s: State, e: Event): Unit {
    if (e.kind !== 'word' && e.kind !== 'voice') throw Error('Expected an utterance')
    return {
      at: s.tick,
      listeners: s.people.map((p, i) => {
        if (p.id === e.actor) return { label: 'Self', words: e.voice.text }
        const cue = hear(s, p, e, this.known[i])
        if (!cue) return null
        const label =
          cue.speaker ??
          { left: 'Left', right: 'Right', ahead: 'Ahead', behind: 'Behind' }[cue.bearing]
        return { label, words: cue.words, masked: cue.masked }
      }),
    }
  }

  // Called after a local tick, including when controls are hidden.
  observe(s: State, events: Event[]) {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]
      if (e.tick < s.tick) break
      if (e.kind !== (s.pacedSpeech ? 'word' : 'voice')) continue
      const start = s.pacedSpeech ? s.people.find((p) => p.id === e.actor)?.speechFrom : e.tick
      const key = JSON.stringify([e.actor, start])
      const line = this.recent.get(key) ?? { end: s.tick, through: s.tick, units: [] as Unit[] }
      line.units.push(this.sample(s, e))
      line.end = s.tick
      this.recent.set(key, line)
    }
    for (const [key, line] of this.recent) if (s.tick > line.end + hold) this.recent.delete(key)
  }

  private heard(t: Tape, turn: Turn, tick: number) {
    const start = turn.result.spokeAt ?? turn.tick
    if (
      !turn.speech ||
      start > tick ||
      turn.result.status !== 'finished' ||
      turn.result.spoken === false
    )
      return
    let entry = this.cache.get(turn)
    if (!entry) {
      const end = t.frames[0].pacedSpeech
        ? articulate(turn.speech, start)?.parts.at(-1)?.tick
        : start + 1
      if (!end) return
      entry = { end, through: start, units: [] }
      this.cache.set(turn, entry)
    }
    const grace = t.frames[0].pacedSpeech ? hold : speakingTime(turn.speech.text)
    if (tick > entry.end + grace) return
    const until = Math.min(t.frames.at(-1)!.tick, entry.end)
    if (entry.through < until) {
      const units: Unit[] = []
      const line = {
        seat: turn.seat,
        tick: start,
        kind: turn.speech.volume,
        words: turn.speech.text,
      }
      delivered(t, line, (s, e) => units.push(this.sample(s, e)), true)
      entry.units = units
      entry.through = until
    }
    return entry.units
  }

  at(tick: number, seat: number): Caption[] {
    const lines: Caption[] = []
    const t = this.tape
    if (t) {
      for (const turn of t.turns) {
        if (turn.tick >= tick) break
        const units = this.heard(t, turn, tick)
        if (!units) continue
        // The earlier sessions delivered a whole line as a single sound.
        const heard = caption(units, seat, t.frames[0].pacedSpeech ? tick : turn.tick + 1)
        if (heard) lines.push(heard)
      }
    } else
      for (const line of this.recent.values()) {
        const heard = caption(line.units, seat, tick)
        if (heard) lines.push(heard)
      }
    return lines.slice(-3)
  }
}
