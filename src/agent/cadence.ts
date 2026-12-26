import type { Sound } from '../perception/evidence.ts'
import type { Body } from '../world/types.ts'

// A short auditory pattern, without a source, a range, or a guarantee
// that the successive footfalls even came from one walker.
type Pattern = {
  side: 1 | -1
  first: number
  last: number
  period: number
  count: number
  due?: number
}

export class Cadence {
  private pattern?: Pattern
  private ready = 0
  private delay: number
  constructor(seed: number) {
    this.delay = 12 + (Math.abs(seed) % 11)
  }
  clear() {
    this.pattern = undefined
  }
  hear(sound: Sound) {
    const tick = sound.tick
    if (sound.words) {
      this.clear()
      this.ready = Math.max(tick + 90, this.ready)
      return
    }
    if (tick < this.ready || sound.sound !== 'step') return
    const side = sound.bearing === 'left' ? 1 : sound.bearing === 'right' ? -1 : 0
    const old = this.pattern
    if (!side) return this.clear()
    if (old && old.side === side) {
      const dt = tick - old.last
      if (dt >= 17 && dt <= 42 && (!old.period || Math.abs(dt - old.period) <= 5)) {
        old.period = old.period ? 0.6 * old.period + 0.4 * dt : dt
        old.count++
        old.last = tick
        if (old.count >= 5 && tick - old.first >= 96) old.due ??= tick + this.delay
        return
      }
    }
    this.pattern = { side, first: tick, last: tick, period: 0, count: 1 }
  }
  step(p: Body, tick: number) {
    const pattern = this.pattern
    if (!pattern) return false
    if (
      tick - pattern.last > 42 ||
      p.fixation ||
      p.paused ||
      p.glance ||
      p.head ||
      p.recovery ||
      p.utterance ||
      p.active?.command.action !== 'walk' ||
      !p.active.path.length ||
      p.active.blocked ||
      p.motion < 0.52 ||
      Math.abs(p.turn) > 1.35 ||
      Math.abs(p.gaze.yaw) > 0.28 ||
      p.gaze.pitch > 0.44
    ) {
      this.clear()
      return false
    }
    if (pattern.due === undefined || tick < pattern.due) return false
    p.glance = {
      start: tick,
      from: { ...p.gaze },
      yaw: pattern.side * 1.53,
      rhythm: 29 + this.delay,
    }
    this.ready = tick + 660 + 11 * this.delay
    this.clear()
    return true
  }
}
