import { unitTicks } from '../world/acoustics.ts'
import { hz, type State } from '../world/types.ts'
import type { Sound } from './evidence.ts'

// Only the ear uses timbre. An unfamiliar voice can eventually sound like
// one heard earlier without supplying the speaker's identity. Keep two
// distinct, substantial samples. A pause separates encounters.
class VoiceTraces {
  private history = new Map<string, number[]>()
  compare(timbre: string, sound: Sound) {
    const { tick, words } = sound
    if (!words || sound.speaker || sound.strength !== 'loud') return
    const voiced = words.replace(/[^\p{L}\p{N}]/gu, '')
    if (unitTicks(voiced) < 20) return
    const recent = (this.history.get(timbre) ?? []).filter((t) => tick > t && tick - t <= 300 * hz)
    if (recent.length === 2 && tick - recent[1] >= 3 * hz) sound.similarVoiceAt = recent[1]
    this.history.set(timbre, [...recent.slice(-1), tick])
  }
}

// One short buffer per audible stream, owned by this listener. Its internal
// keys are never supplied as names. Do not join across a change in identity,
// direction or audibility. A partial phrase expires on the listener's clock
// even if the speaker is now inaudible.
type Segment = { onset: number; end: number; stream: string; sound: Sound }
export class Listening {
  private pending = new Map<string, { first: number; onset: number; sound: Sound }>()
  private traces = new VoiceTraces()
  private released: Segment[] = []
  private last?: { end: number; timbre: string; tick: number; speaker?: string }
  private interrupted = false
  get busy() {
    return this.pending.size > 0
  }
  private release(stream: string, tick: number, out: Sound[]) {
    const phrase = this.pending.get(stream)
    if (!phrase) return
    this.pending.delete(stream)
    const words = phrase.sound.words!.trim()
    if (words) {
      const sound = { ...phrase.sound, tick, words }
      this.released.push({ stream, sound, onset: phrase.onset, end: phrase.sound.tick })
      out.push(sound)
    }
  }
  receive(stream: string, heard: Sound, out: Sound[]) {
    const old = this.pending.get(stream)
    const compatible =
      old &&
      heard.words &&
      // Compare the onset of this audible unit to the end of the previous
      // one. Never release a phrase just because of hidden activity.
      heard.tick - unitTicks(heard.words) === old.sound.tick &&
      old.sound.speaker === heard.speaker &&
      old.sound.bearing === heard.bearing &&
      old.sound.strength === heard.strength
    if (old && !compatible) this.release(stream, heard.tick, out)
    if (!heard.words) {
      this.interrupted = true
      out.push(heard)
      return
    }
    const first = compatible ? old.first : heard.tick
    const words = (compatible ? old.sound.words : '') + heard.words
    const onset = compatible ? old.onset : heard.tick - unitTicks(heard.words)
    this.pending.set(stream, { first, onset, sound: { ...heard, words } })
    if (heard.tick - first >= 48 || /[，、。！？,.!?…;；]/u.test(heard.words))
      this.release(stream, heard.tick, out)
  }
  advance(s: State, out: Sound[]) {
    const now = s.tick
    for (const [stream, { first, sound }] of this.pending)
      if (now - first >= 60 || now - sound.tick >= 48) this.release(stream, now, out)
    // One timestamp must identify a single heard phrase. Don't learn a
    // match from overlapping releases or from words that never arrived.
    if (this.interrupted || this.released.length > 1 || this.pending.size > 1) this.last = undefined
    if (s.voiceMemory && this.released.length === 1) {
      const { stream, sound, onset, end } = this.released[0]
      const timbre = s.people.find((p) => p.id === stream)?.voice
      if (timbre) this.traces.compare(timbre, sound)
      // A word boundary without silence is an acoustic cue. Do not use
      // utterance IDs, total duration or subsequent text. If any audible
      // unit was lost, its duration leaves a gap before the next onset.
      if (s.voiceMemory === 'phrases') {
        const old = this.last
        this.last = undefined
        if (timbre && !this.interrupted && !this.pending.size) {
          const { tick, speaker } = sound
          if (
            old?.timbre === timbre &&
            old.speaker === speaker &&
            old.end === onset &&
            old.tick < tick
          )
            sound.continuesAt = old.tick
          this.last = { end, timbre, tick, speaker }
        }
      }
    }
    this.interrupted = false
    this.released.length = 0
  }
}
