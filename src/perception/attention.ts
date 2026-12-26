import { hz } from '../core/gait.ts'
import type { Cue, Image, Observation, Self, Sight } from './evidence.ts'

export type Trigger =
  | 'initial'
  | 'periodic'
  | 'reminder'
  | 'inspection'
  | 'change'
  | 'reveal'
  | 'voice'
  | 'sound'
  | 'touch'
  | 'cold'
  | 'effort'
  | 'progress'
export type Focus = 'ordinary' | 'busy' | 'watching'
export type Sample = {
  observations: Observation[]
  focus?: Focus
  pending?: boolean
  inspect?: boolean
}
export type Selection = {
  tick: number
  triggers: Trigger[]
  self: Self
  images: Image[]
  sensations: Cue[]
}

export function picture({ tick, frame, width, height, png }: Sight): Image {
  return { tick, frame, width, height, png }
}
function change(a: Sight, b: Sight) {
  if (a.luma.length !== b.luma.length) return 0
  let changed = 0
  for (let i = 0; i < a.luma.length; i++) if (Math.abs(a.luma[i] - b.luma[i]) > 26) changed++
  return changed / a.luma.length
}
function cueKey(e: Cue) {
  if (e.sense === 'touch') return e.site
  if (e.sense === 'cold') return e.sense
  return JSON.stringify([e.sound, e.bearing, e.speaker, e.words])
}

// This layer consumes only the listener's stream and attention settings.
// No decision can depend on a developer event or another actor's schedule.
export class Attention {
  private recent: Observation[] = []
  private self?: Self
  private last = -Infinity
  private lastCold = 0
  private reference?: Sight
  private inspect = false
  private latest = new Map<string, Cue>()
  private onsets = new Set<Cue>()

  private note(cue: Cue) {
    const key = cueKey(cue)
    const prev = this.latest.get(key)
    this.latest.set(key, cue)
    if (cue.sense === 'cold') return
    if (cue.sense === 'hearing') {
      if (!prev || cue.tick - prev.tick > hz) this.onsets.add(cue)
    } else if (
      !prev ||
      prev.sense !== 'touch' ||
      prev.direction !== cue.direction ||
      Math.abs(cue.strength - prev.strength) > 0.15
    )
      this.onsets.add(cue)
  }

  update(sample: Sample): Selection | null {
    this.inspect ||= !!sample.inspect
    let current: Sight | undefined
    for (const e of sample.observations) {
      this.recent.push(e)
      if (e.sense === 'sight') {
        current = e
        // Reset the visual baseline during self-motion instead of asking for a
        // decision on every stride, head turn or camera bob.
        if (e.moving || this.reference?.moving) this.reference = e
      } else if (e.sense === 'body') this.self = e
      else this.note(e)
    }
    if (!current) return null
    const now = current.tick
    const cutoff = now - 3 * hz
    this.recent = this.recent.filter((e) => e.tick >= cutoff)
    for (const e of this.onsets) if (e.tick < cutoff) this.onsets.delete(e)
    for (const [key, e] of this.latest)
      if (e.sense === 'hearing' && e.tick < cutoff) this.latest.delete(key)
    if (sample.pending || (!this.inspect && now - this.last < 0.8 * hz)) return null
    if (!this.self) throw new Error('A private view needs a body sample')
    const busy = sample.focus === 'busy'
    const triggers = new Set<Trigger>()
    const selected = new Map<string, Cue>()
    if (this.last === -Infinity) triggers.add('initial')
    else if (now - this.last >= 2 * hz) triggers.add('periodic')
    if (this.inspect) triggers.add('inspection')
    const threshold = busy ? 0.045 : sample.focus === 'watching' ? 0.003 : 0.01
    // Take the middle of the longest visible change. Picking the highest
    // contrast pixel count can encode which side of a scene is brighter in
    // the timestamp of an otherwise identical gesture.
    let burst: Sight[] = []
    let longest: Sight[] = []
    const base = this.reference
    for (const e of this.recent) {
      if (
        e.tick < this.last ||
        (e.tick === this.last && (e.sense === 'body' || e.sense === 'sight'))
      )
        continue
      if (e.sense === 'sight') {
        if (base && e.tick > base.tick && !e.moving) {
          if (change(base, e) >= threshold) {
            burst.push(e)
            if (burst.length >= longest.length) longest = burst
          } else burst = []
        }
      } else if (e.sense === 'body') {
        if (this.last !== -Infinity && ((e.activity === 'idle' && !e.step) || e.paused))
          triggers.add('progress')
      } else if (e.sense === 'cold') {
        if (e.strength >= (busy ? 0.8 : 0.5) && this.lastCold < e.strength - 0.2)
          triggers.add('cold')
      } else if (this.onsets.has(e)) {
        if (e.sense === 'hearing') {
          if (e.words) triggers.add('voice')
          else if (!busy || e.strength === 'loud') triggers.add('sound')
        } else if (e.strength >= (busy ? 0.65 : 0.42)) triggers.add('touch')
        selected.set(cueKey(e), e)
      }
    }
    const images: Image[] = []
    const peak = longest[Math.floor(longest.length / 2)]
    if (peak && base) {
      triggers.add('change')
      if (
        peak !== current &&
        change(base, current) < change(base, peak) * 0.65 &&
        change(peak, current) >= threshold
      )
        images.push(picture(peak))
    }
    if (!triggers.size) return null
    images.push(picture(current))
    for (const [k, c] of this.latest) {
      if (c.sense === 'cold' && c.strength > 0) {
        selected.set(k, c)
        if (triggers.has('cold')) this.lastCold = c.strength
      }
      if (this.inspect && c.sense === 'touch') selected.set(k, c)
    }
    this.last = now
    this.reference = current
    this.inspect = false
    this.onsets.clear()
    return {
      tick: now,
      triggers: [...triggers],
      self: this.self,
      images,
      sensations: [...selected.values()].sort((a, b) => a.tick - b.tick),
    }
  }
}

export function replay(stream: Sample[]) {
  const attention = new Attention()
  return stream.map((sample) => attention.update(sample)).filter((s) => s !== null)
}
