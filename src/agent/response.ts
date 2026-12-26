import { angle, distance } from '../core/plan.ts'
import type { Encounters } from '../perception/encounters.ts'
import type { Sound } from '../perception/evidence.ts'
import type { Body, Sector, XYZ } from '../world/types.ts'
import type { World } from '../world/world.ts'

type Turn = {
  onset: number
  sector: Sector & { heard: number }
  familiar: boolean
  phrase?: number
}
type Exchange = {
  onset: number
  seen: number
  point: XYZ
  resume: boolean
  nodded: boolean
  from: Body['gaze']
}

// A local listener can lend attention to a nearby voice, keep the unfinished
// work, and then return to it. Input is restricted to the listener's own
// pose, heard units and points reconstructed from their current image.
export class ListeningPause {
  private turn?: Turn
  private exchange?: Exchange
  private glimpse?: { point: XYZ; tick: number }
  private cooldown = 0
  private offset: number
  private memory: Encounters
  constructor(seed: number, memory: Encounters) {
    this.memory = memory
    this.offset = seed % 11
  }
  get hearing() {
    return !!this.turn
  }
  get active() {
    return !!this.exchange
  }
  acknowledged(tick: number) {
    const e = this.exchange
    return e?.nodded && e.seen === tick && !!this.turn && tick - this.turn.sector.heard >= 21
  }
  clear() {
    this.exchange = undefined
    this.turn = undefined
    this.glimpse = undefined
  }
  hear(p: Body, sound: Sound) {
    if (!sound.words || sound.bearing === 'behind' || sound.tick < this.cooldown) return
    const side = sound.bearing === 'left' ? 1 : sound.bearing === 'right' ? -1 : 0
    const sector = { side, heading: p.yaw + p.gaze.yaw, heard: sound.tick } as const
    const prev = this.turn
    const onset = prev && sound.tick - prev.sector.heard <= 53 ? prev.onset : sound.tick
    this.turn = {
      onset,
      sector,
      familiar: !!sound.speaker,
      phrase: /[.!?;,。！？；，、]$/u.test(sound.words.trim()) ? sound.tick : prev?.phrase,
    }
  }
  // The controller can call this between long decisions. Deliberate
  // gestures and hand work retain priority. Only the local routine uses
  // this policy. A model or player remains free to ignore or interrupt.
  step(world: World, p: Body, sample: (sector: Sector) => XYZ | undefined, greeting = false) {
    const { tick } = world.state
    const turn = this.turn
    if (!turn) return false
    const { id } = p
    const age = tick - turn.onset
    const quiet = tick - turn.sector.heard
    const ongoing = this.exchange
    // A previously seen gesture can draw the listener's gaze aside.
    // Reconsider the conversation when the eyes return.
    if (ongoing && p.glance?.indicated !== undefined) return false
    if (
      ongoing &&
      (tick - ongoing.seen > 32 || tick - ongoing.onset > 340 || quiet > 65 + this.offset)
    ) {
      this.clear()
      this.cooldown = tick + 190 + this.offset * 6
      if (ongoing.resume) world.resume(id)
      if (!p.queue.length || p.queue[0].action === 'wait') world.fixate(id, ongoing.from, 18)
      return true
    }
    if (!ongoing && quiet > 49) {
      this.clear()
      return false
    }
    // Hearing speech during a visual greeting can extend that same stop.
    // The saved walk stays intact until the listener is ready to move.
    const carry = greeting && p.paused?.reason === 'greeting' && !p.active && !p.queue.length
    if (
      !ongoing &&
      (p.recovery ||
        p.bend ||
        (!carry && (p.fixation || p.paused)) ||
        p.utterance ||
        p.gaze.pitch > 0.53 ||
        (p.active && !['wait', 'walk'].includes(p.active.command.action)))
    )
      return false
    // Motor preparation has its own clock. An already seen patch can
    // guide an initial glance between two visual samples.
    const expose = tick % 10 === this.offset % 10
    if (!expose && (ongoing || age < 13 + this.offset || !this.glimpse)) return false
    const fresh = expose ? sample(turn.sector) : undefined
    if (fresh) this.glimpse = { point: fresh, tick }
    // A step can carry a face out of view before the turn starts.
    // Aim once at that remembered patch. Sustained looking needs new evidence.
    if (
      !this.glimpse ||
      tick - this.glimpse.tick > 24 ||
      this.glimpse.tick < turn.onset ||
      age < 13 + this.offset ||
      (ongoing && !fresh)
    )
      return false
    const { point } = this.glimpse
    const range = distance(p, point)
    const bearing = angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw)
    if (range > (turn.familiar ? 3.15 : 2.4) || Math.abs(bearing) > 1.15) return false
    if (ongoing && distance(point, ongoing.point) > 0.47) return false
    const interaction = (this.exchange ??= {
      onset: tick,
      seen: tick,
      point,
      nodded: false,
      from: { ...(p.glance?.from ?? p.gaze) },
      resume: carry || world.interrupt(id, 'listening'),
    })
    if (fresh && turn.familiar && quiet < 25) this.memory.remember(tick, point, true)
    interaction.seen = this.glimpse.tick
    interaction.point = point
    // Let the listener look back to work occasionally during a long line.
    const elapsed = tick - interaction.onset
    if (elapsed < 109 || elapsed > 136) world.fixate(id, point, 13)
    else world.fixate(id, { yaw: bearing * 0.55, pitch: 0.21 }, 10)
    const boundary = turn.phrase !== undefined && tick - turn.phrase <= 27
    if (
      fresh &&
      !interaction.nodded &&
      elapsed >= 19 + this.offset &&
      Math.abs(angle(bearing - p.gaze.yaw)) < 0.19 &&
      (boundary || quiet >= 14 + this.offset)
    ) {
      interaction.nodded = world.gesture(id, {
        axis: 'pitch',
        degrees: 5 + (this.offset % 5),
        cycles: 1,
      })
    }
    return true
  }
}
