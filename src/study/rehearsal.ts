import { Actor } from './actor.ts'
import type { Command } from './actor.ts'
import { hall } from './plan.ts'

// A saved blocking sequence for art review. It uses the same requests as a
// future controller. There are no timed teleports, camera cues, or prop edits.
const directions: { wait: number; command: Command }[] = [
  { wait: 0.46, command: { action: 'walk', ...hall.start } },
  { wait: 0.12, command: { action: 'face', yaw: 0.48 } },
  { wait: 0.64, command: { action: 'listen' } },
  { wait: 0.28, command: { action: 'take' } },
  { wait: 0.66, command: { action: 'walk', x: 0.14, z: 1.91 } },
  { wait: 0, command: { action: 'face', yaw: 0.24 } },
  { wait: 0.46, command: { action: 'idle' } },
]

export class Rehearsal {
  private index = directions.length
  private readyAt: number | null = null
  get active() {
    return this.index < directions.length
  }
  start(actor: Actor) {
    // This resets only the review scene, and only on an explicit restart.
    Object.assign(actor, new Actor(), { x: hall.arch.x, z: -12.43, yaw: 0, targetYaw: 0 })
    this.index = 0
    this.readyAt = null
  }
  stop() {
    this.index = directions.length
    this.readyAt = null
  }
  tick(actor: Actor) {
    if (!this.active || actor.action !== 'idle' || actor.state.phase === 'turning') return
    const step = directions[this.index]
    this.readyAt ??= actor.time + step.wait
    if (actor.time < this.readyAt) return
    if (!actor.command(step.command)) {
      this.stop()
      return
    }
    this.index++
    this.readyAt = null
  }
}
