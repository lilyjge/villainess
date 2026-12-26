import { angle, clamp, distance } from '../core/plan.ts'
import type { DirectionCue } from '../perception/gesture.ts'
import type { Body } from '../world/types.ts'

// Orient to a side after two independent, recent glimpses. Never
// follow an invisible ray to an intended referent. Do not interrupt a
// deliberate watch, chosen movement, hand action or the act of speaking.
export class JointLook {
  private previous?: { tick: number; cue: DirectionCue }
  private next = 0
  private variation: number
  constructor(seed: number) {
    this.variation = Math.abs(seed) % 13
  }
  clear() {
    this.previous = undefined
  }
  // Spend one more private look on a potential cue between the sparse
  // local scans. It still needs to be visible in two separate pictures.
  confirmAt(tick: number) {
    return !!this.previous && tick === this.previous.tick + 10
  }
  observe(p: Body, tick: number, read: () => DirectionCue[], listening = false) {
    const glance = p.glance
    if (
      tick < this.next ||
      p.utterance ||
      p.recovery ||
      p.bend ||
      (!listening && (p.fixation || p.paused || p.head)) ||
      (p.active && p.active.command.action !== 'wait') ||
      (glance && !glance.sector) ||
      p.motion > 0.15 ||
      Math.abs(p.turn) > 0.45 ||
      Math.abs(p.gaze.pitch) > 0.52
    ) {
      this.clear()
      return false
    }
    const signals = read()
    const cue = signals[0]
    if (
      signals.length !== 1 ||
      distance(p, cue.point) > 4.2 ||
      Math.abs(angle(cue.bearing - p.yaw - p.gaze.yaw)) > 0.59 ||
      (glance?.patch && distance(glance.patch, cue.point) > 0.36)
    ) {
      this.clear()
      return false
    }
    const prior = this.previous
    this.previous = { tick, cue }
    if (
      !prior ||
      tick - prior.tick < 8 ||
      tick - prior.tick > 22 ||
      prior.cue.side !== cue.side ||
      distance(prior.cue.point, cue.point) > 0.17 ||
      Math.abs(prior.cue.point.y - cue.point.y) > 0.12 ||
      (glance && tick - glance.start < 16)
    )
      return false
    const yaw = clamp(
      angle(cue.bearing - p.yaw) + cue.side * (0.77 + 0.009 * this.variation),
      -1.1,
      1.1,
    )
    if (Math.abs(yaw - p.gaze.yaw) < 0.23) return false
    const from = glance?.from ?? p.gaze
    if (listening) delete p.fixation
    p.glance = { start: tick, from: { ...from }, yaw, indicated: 37 + this.variation }
    this.next = tick + 264 + this.variation * 6
    this.clear()
    return true
  }
}
