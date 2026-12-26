import { describeStep, lesson, type Lesson } from '../content/lesson.ts'
import { recognize } from '../perception/cue.ts'
import type { Eyes } from '../perception/eyes.ts'
import type { Profile } from '../perception/run.ts'
import type { Body, Event } from '../world/types.ts'
import type { World } from '../world/world.ts'
import { aim, enact } from './enact.ts'

export function busy(p: Body) {
  return !!(p.active || p.queue.length || p.recovery || p.utterance || p.head || p.paused)
}

// Try an example once. A movement is issued only after its predecessor.
// An interruption or physical failure cannot count as finishing the rest.
// The activity record is for the spectator, outside personal memory.
export class Repeat {
  private steps: Lesson
  private index = 0
  private doing = false
  private looking = false
  private ready = 0
  private retries = 0
  result?: { tick: number; text: string }
  constructor(steps: Lesson) {
    this.steps = lesson(steps)
  }
  get activity() {
    const s = this.steps[this.index]
    return (
      this.result?.text ??
      'Trying ' + (this.index + 1) + '/' + this.steps.length + ' · ' + describeStep(s)
    )
  }
  interrupt(tick: number, reason: string) {
    this.result ??= {
      tick,
      text: 'Stopped at ' + (this.index + 1) + '/' + this.steps.length + ' · ' + reason,
    }
  }
  effect(e: Event) {
    if (!this.doing || this.result) return
    if (e.kind === 'fail') this.interrupt(e.tick, e.why)
    else if (e.kind === 'cancel') this.interrupt(e.tick, 'interrupted')
  }
  step(
    world: World,
    p: Body,
    places: NonNullable<Profile['destinations']>,
    eyes?: Partial<Pick<Eyes, 'study'>>,
  ) {
    const { tick } = world.state
    if (this.result) return false
    if (tick < this.ready || busy(p) || p.glance) return true
    if (this.doing) {
      this.index++
      this.doing = false
      this.looking = false
      this.retries = 0
      this.ready = tick + 13
      if (this.index === this.steps.length) {
        this.result = {
          tick,
          text: 'Finished ' + this.index + (this.index === 1 ? ' movement' : ' movements'),
        }
      }
      return true
    }
    const step = this.steps[this.index]
    if ('move' in step) {
      // Start the line on a world tick so the speech onset, listener
      // evidence and saved captions all agree.
      const issued =
        step.move.action === 'speak'
          ? world.enqueue(p.id, { action: 'speak', voice: step.move.speech, ticks: 1 })
          : enact(world, p, places, step.move)
      if (!issued) this.interrupt(tick, 'could not start')
      else {
        this.doing = true
        this.ready = tick + (step.move.action === 'smile' ? 48 : 1)
      }
      return true
    }
    if (!eyes?.study) {
      this.interrupt(tick, 'no picture')
      return true
    }
    if (!this.looking) {
      const { yaw, pitch } = step
      world.enqueue(p.id, { action: 'look', gaze: { yaw, pitch } })
      this.looking = true
      this.ready = tick + 20
      return true
    }
    // A fresh look after a brief occlusion is cheap. Search only this
    // person's current picture and issue no movement on a failed match.
    let found = false
    this.doing = eyes.study(world.state, p, false, (field, depth) => {
      const uv = recognize(field, step.cue)
      if (!uv) return false
      found = true
      return aim(world, p, depth, field.frame, uv, step.target)
    })
    if (!this.doing) {
      if (found) this.interrupt(tick, 'could not start')
      else if (++this.retries >= 3) this.interrupt(tick, 'lost the visual cue')
      else {
        this.looking = false
        this.ready = tick + 17
      }
    }
    return true
  }
}
