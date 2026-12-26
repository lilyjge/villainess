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
export class Listening {
  private pending = new Map<string, { first: number; sound: Sound }>()
  private traces = new VoiceTraces()
  private released: { stream: string; sound: Sound }[] = []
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
      this.released.push({ stream, sound })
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
      out.push(heard)
      return
    }
    const first = compatible ? old.first : heard.tick
    const words = (compatible ? old.sound.words : '') + heard.words
    this.pending.set(stream, { first, sound: { ...heard, words } })
    if (heard.tick - first >= 48 || /[，、。！？,.!?…;；]/u.test(heard.words))
      this.release(stream, heard.tick, out)
  }
  advance(s: State, out: Sound[]) {
    const now = s.tick
    for (const [stream, { first, sound }] of this.pending)
      if (now - first >= 60 || now - sound.tick >= 48) this.release(stream, now, out)
    // One timestamp must identify a single heard phrase. Don't learn a
    // match from overlapping releases or from words that never arrived.
    if (s.voiceMemory && this.released.length === 1) {
      const { stream, sound } = this.released[0]
      const timbre = s.people.find((p) => p.id === stream)?.voice
      if (timbre) this.traces.compare(timbre, sound)
    }
    this.released.length = 0
  }
}
