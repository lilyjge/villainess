import { clamp } from '../core/plan.ts'
import type { Sound } from '../perception/evidence.ts'
import { hz, type Body, type State } from '../world/types.ts'

// Match whole words or runs of Han characters. Keep punctuation as a
// separator so two different clauses can't accidentally form a title.
function units(text: string) {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}'-])+|\S/gu) ?? []
  )
}

type Cue = { heardAt: number; bearing: Sound['bearing'] }

// One per listener. Private terms are neither roster entries nor a
// classifier of intent. A mention about someone can catch their ear too.
export class Address {
  private terms: string[][]
  private tail?: { tick: number; words: string[]; speaker?: string }
  private latest?: Cue
  private pending?: Cue
  private next = 0
  private offset: number
  constructor(terms: string[] | undefined, seed: number) {
    this.terms = (terms ?? []).map(units).filter((a) => a.length)
    this.offset = Math.abs(seed) % 17
  }
  hear(sound: Sound) {
    if (!this.terms.length || sound.sound !== 'voice') return false
    const old = this.tail
    this.tail = undefined
    if (!sound.words || sound.masked || sound.strength === 'faint') return false
    const { tick, speaker, bearing } = sound
    const prefix =
      old && old.tick < tick && old.tick === sound.continuesAt && old.speaker === speaker
        ? old.words
        : []
    const words = prefix.concat(units(sound.words))
    this.tail = { tick, words: words.slice(-48), speaker }
    for (const name of this.terms) {
      // A new match must include at least one newly released unit.
      for (
        let i = Math.max(0, prefix.length - name.length + 1);
        i <= words.length - name.length;
        i++
      ) {
        if (!name.every((w, j) => words[i + j] === w)) continue
        this.latest = { heardAt: tick, bearing }
        if (tick >= this.next) this.pending = this.latest
        return true
      }
    }
    return false
  }
  takeCue(tick: number) {
    const c = this.latest
    if (!c || tick < c.heardAt) return
    this.latest = undefined
    if (tick - c.heardAt < 6 * hz) return { ...c }
  }
  clear() {
    this.latest = undefined
    this.pending = undefined
    this.tail = undefined
  }
  step(
    p: Body,
    { tick, responsive, socialGaze }: Pick<State, 'tick' | 'responsive' | 'socialGaze'>,
  ) {
    const c = this.pending
    this.pending = undefined
    if (
      !c ||
      c.heardAt !== tick ||
      !responsive ||
      !socialGaze ||
      p.fixation ||
      p.recovery ||
      p.bend ||
      p.head ||
      p.utterance ||
      p.glance?.indicated !== undefined ||
      (p.speechUntil ?? 0) > tick ||
      p.gaze.pitch > 0.53 ||
      (p.active && !['walk', 'wait'].includes(p.active.command.action))
    )
      return false

    this.next = tick + 150 + this.offset
    const side = c.bearing === 'left' ? 1 : c.bearing === 'right' ? -1 : 0
    // There is no left/right evidence behind. Pick a shoulder based on
    // the current pose and individual bias. Never aim at an unseen source.
    const shoulder = Math.abs(p.gaze.yaw) > 0.17 ? Math.sign(p.gaze.yaw) : this.offset % 2 ? 1 : -1
    const turn = p.active?.command.action === 'walk' ? 0.69 : 1.05
    p.glance = {
      start: tick + 10 + (this.offset % 8),
      from: { ...(p.glance?.from ?? p.gaze) },
      yaw: c.bearing === 'behind' ? shoulder * 1.12 : clamp(p.gaze.yaw + side * turn, -1.12, 1.12),
      called: 96 + this.offset,
    }
    if (c.bearing !== 'behind') {
      p.glance.sector = { side, heading: p.yaw + p.gaze.yaw }
      if (socialGaze === 'motion') p.glance.sector.heard = tick
    }
    return true
  }
}
