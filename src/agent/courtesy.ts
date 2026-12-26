import type { LocalSpeech } from '../content/setting.ts'
import { hz, type Body } from '../world/types.ts'

// An optional verbal accompaniment to a local routine's gesture. Each cue
// comes from this person's own sensor history. The words come from the user.
export class Courtesy {
  private said = new Map<string, number>()
  private lines: LocalSpeech
  private cursor: number
  constructor(lines: LocalSpeech, seed: number) {
    this.lines = structuredClone(lines)
    this.cursor = Math.abs(seed)
  }
  consider(tick: number, p: Body, occasion: keyof LocalSpeech) {
    // Do not talk over a voice (including masked speech) or start a
    // chain of acknowledgements. Keep walking and hand work independent.
    if (
      p.utterance ||
      p.prepared ||
      p.ear?.focus ||
      p.ear?.evidence.length ||
      p.recovery ||
      p.bend ||
      p.glance?.indicated !== undefined ||
      p.queue.some((cmd) => cmd.action === 'speak') ||
      tick - (p.speechUntil ?? -Infinity) < 18 * hz
    )
      return
    const options = this.lines[occasion]?.filter(
      (text) => tick - (this.said.get(text) ?? -Infinity) >= 120 * hz,
    )
    if (!options?.length) return
    return options[this.cursor % options.length]
  }
  remember(text: string, tick: number) {
    if (this.lines.greet?.includes(text) || this.lines.acknowledge?.includes(text)) {
      this.said.set(text, tick)
      this.cursor++
    }
  }
}
