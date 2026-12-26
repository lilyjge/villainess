import { hz } from '../core/gait.ts'
import { angle, distance } from '../core/plan.ts'
import type { Encounters } from '../perception/encounters.ts'
import { Facing, type facing } from '../perception/front.ts'
import type { Body, XYZ } from '../world/types.ts'
import type { World } from '../world/world.ts'

type Meeting = {
  start: number
  seen: number
  point: XYZ
  paused: boolean
  signed: boolean
  returning?: 'heard' | 'seen'
  walk: boolean
}

// One private observer for local routines. A recent front view can
// invite a brief look. Keep walking past a moving person. A stationary
// patch can prompt a short pause, with a fresh look before any gesture.
// No shared state, name or signal that the other observer has responded.
export class Greeting {
  readonly facing = new Facing()
  private meeting?: Meeting
  private next = 0
  private check?: number
  private variation: number
  private memory: Encounters
  constructor(seed: number, memory: Encounters) {
    this.memory = memory
    this.variation = Math.abs(seed) % 23
  }
  get active() {
    return !!this.meeting
  }
  signed(tick: number) {
    const m = this.meeting
    return m?.signed && m.seen === tick
  }
  clear() {
    this.meeting = undefined
    this.check = undefined
    this.facing.clear()
  }
  private leave(world: World, p: Body) {
    this.meeting = undefined
    this.check = undefined
    if (p.paused?.reason === 'greeting') world.resume(p.id)
    return true
  }
  step(
    world: World,
    p: Body,
    due: boolean,
    hearing: boolean,
    picture: () => ReturnType<typeof facing>,
  ) {
    const { tick } = world.state
    // The ear can have locked onto a voice before a whole word has
    // arrived. Only the presence of that local signal matters here.
    const m = this.meeting
    const speech = hearing || !!p.ear?.focus
    if (speech) {
      this.next = Math.max(this.next, tick + 115)
      // A listener already standing here may keep the same pause
      // until the first words and their visible source are resolved.
      if (!m?.paused) {
        this.check = undefined
        return m ? this.leave(world, p) : false
      }
    }
    const action = p.active?.command
    const walking = action?.action === 'walk'
    if (m) {
      const elapsed = tick - m.start
      if (
        p.utterance ||
        p.recovery ||
        p.bend ||
        (m.paused
          ? p.paused?.reason !== 'greeting'
          : walking !== m.walk || (!walking && action?.action !== 'wait')) ||
        elapsed >= (m.paused ? 90 : 25) + this.variation + (m.returning === 'heard' ? 16 : 0) ||
        tick - m.seen > 24
      )
        return this.leave(world, p)
      if (this.check !== tick) return false
      this.check = tick + 10
      const sample = picture()
      this.facing.observe(tick, sample)
      if (!sample || distance(m.point, sample.point) > 0.4) return false
      const { point } = sample
      const yaw = angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw)
      if (distance(p, point) < 0.9 || Math.abs(yaw) > 0.82) return this.leave(world, p)
      m.point = point
      m.seen = tick
      world.fixate(p.id, point, 13)
      if (
        !speech &&
        !m.signed &&
        elapsed >= (m.returning === 'heard' ? 8 : 12) + (this.variation % 9) &&
        Math.abs(yaw - p.gaze.yaw) < 0.21
      ) {
        m.signed = true
        this.memory.remember(tick, point, false)
        if (m.paused || m.returning === 'heard' || this.variation % 3 === 0)
          world.gesture(p.id, { axis: 'pitch', degrees: 6 + (this.variation % 4), cycles: 1 })
        else if (!p.expression)
          world.express(p.id, { smile: 0.12, lift: 0.24, knit: 0, widen: 0.07, holdSeconds: 0.34 })
      }
      return true
    }

    if (
      tick < this.next ||
      p.paused ||
      p.utterance ||
      p.recovery ||
      p.bend ||
      p.head ||
      p.fixation ||
      (p.glance && !p.glance.passing) ||
      Math.abs(p.turn) > 1.2 ||
      p.gaze.pitch > 0.41 ||
      (walking
        ? p.motion < 0.42 ||
          !p.active!.path.length ||
          p.active!.blocked ||
          p.active!.order ||
          action.follow !== undefined ||
          action.trail ||
          p.queue.length
        : action?.action !== 'wait')
    ) {
      this.check = undefined
      return false
    }
    if (!due && this.check !== tick) return false
    const image = picture()
    this.check = image ? tick + 10 : undefined
    const cue = this.facing.observe(tick, image)
    if (!cue || (!walking && cue.still)) return false
    const { point } = cue
    const range = distance(p, point)
    if (
      range < 1.25 ||
      range > 3.25 ||
      Math.abs(angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw)) > 0.69
    )
      return false
    // A paused walk retains its destination. Deliberate sequences and
    // work with a hand, or a voice in the middle of a line, take priority.
    const reminder = this.memory.recall(tick, point)
    const returning = reminder ? (reminder.voice ? 'heard' : 'seen') : undefined
    // A recent silent acknowledgement can be enough. On seeing the
    // same tones again, look up without stopping the walk a second time.
    const paused = !!(
      walking &&
      cue.still &&
      range < 2.72 &&
      !(reminder && !reminder.voice && tick - reminder.earlier < 60 * hz) &&
      world.interrupt(p.id, 'greeting')
    )
    this.meeting = {
      start: tick,
      seen: tick,
      point,
      paused,
      signed: false,
      walk: walking,
      returning,
    }
    this.next = tick + 620 + this.variation * 9
    return world.fixate(p.id, point, 13)
  }
}
