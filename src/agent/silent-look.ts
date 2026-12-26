import { angle, distance } from '../core/plan.ts'
import { BriefMotion, type ShortMovement } from '../perception/brief-motion.ts'
import type { Body, XYZ } from '../world/types.ts'
import type { World } from '../world/world.ts'

// The no-call routine can look toward a brief movement it noticed.
// Model-led residents get the observation and make their own choice.
export class SilentLook {
  private detector = new BriefMotion()
  private variation: number
  private next = 0
  private check?: { tick: number; point: XYZ }
  private last?: ShortMovement
  constructor(seed: number) {
    this.variation = Math.abs(seed) % 31
  }
  clear() {
    this.detector.clear()
    this.check = undefined
    this.last = undefined
  }
  recent(tick: number) {
    return this.last && tick - this.last.tick < 240 ? this.last : undefined
  }
  step(
    world: World,
    p: Body,
    scan: boolean,
    sample: (detector: BriefMotion) => ReturnType<BriefMotion['observe']>,
    confirm: () => XYZ | undefined,
  ) {
    const { tick } = world.state
    if (
      p.glance ||
      p.utterance ||
      p.recovery ||
      p.bend ||
      p.head ||
      p.paused ||
      p.motion > 0.1 ||
      Math.abs(p.turn) > 0.5 ||
      Math.abs(p.gaze.pitch) > 0.42 ||
      (p.active && p.active.command.action !== 'wait')
    ) {
      this.detector.clear()
      this.check = undefined
      return false
    }
    if (this.check) {
      const due = this.check
      if (tick < due.tick) return false
      this.check = undefined
      // Another voice or a change of gaze can break the exchange.
      const target = p.fixation?.target
      if (
        tick !== due.tick ||
        !target ||
        'yaw' in target ||
        target.y !== due.point.y ||
        distance(target, due.point) > 0.001
      )
        return false
      const fresh = confirm()
      if (!fresh || distance(fresh, due.point) > 0.13 || Math.abs(fresh.y - due.point.y) > 0.12)
        return false
      return world.gesture(p.id, { axis: 'pitch', degrees: 5 + (this.variation % 4), cycles: 1 })
    }
    if (tick < this.next || p.fixation || (!scan && !this.detector.due(tick))) return false
    const seen = sample(this.detector)
    if (!seen) return false
    const { cue, point } = seen
    this.last = cue
    const range = distance(point, p)
    if (range > 3.12 || Math.abs(angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw)) > 0.93)
      return false
    this.next = tick + 408 + this.variation * 4
    if (!world.fixate(p.id, point, 34 + (this.variation % 12))) return false
    // Briefly acknowledge some nearby dips. No agreement, affect,
    // change of goal or knowledge about the other person follows.
    if (cue.pattern === 'down and back' && range < 2.65 && this.variation % 4 !== 3)
      this.check = { tick: tick + 12 + (this.variation % 9), point }
    return true
  }
}
