import { angle, distance, type Point } from '../core/plan.ts'
import { directStep } from '../world/sequence.ts'
import { hz, type Body, type Command } from '../world/types.ts'

// A keystroke asks for an ordinary, finite movement. While held, extend
// that movement before braking. There is no velocity stored outside the
// simulator. The same world steps reproduce each recorded interval.
export type Direction = 'w' | 'a' | 's' | 'd' | 'q' | 'e'
export const direction = (key: string): key is Direction =>
  key.length === 1 && 'wasdqe'.includes(key)
type Motion = Extract<Command, { action: 'walk' | 'turn' }> | 'stop'
const tap = Math.round(0.2 * hz)
const curve = 1.55 // radians per metre

function walk(p: Body, yaw: number, bend: number, metres: number): Motion {
  // A direct step checks the next footfall even if the requested end
  // lies past a wall. Never query a route around an unseen obstruction.
  if (!bend)
    return {
      action: 'walk',
      to: { x: p.x + Math.sin(yaw) * metres, z: p.z + Math.cos(yaw) * metres },
      trail: [],
    }
  const trail: Point[] = []
  const samples = Math.ceil(metres / 0.075)
  const d = metres / samples
  let { x, z } = p
  for (let i = 0; i < samples; i++) {
    const a = yaw + (i + 0.5) * d * curve * bend
    x += Math.sin(a) * d
    z += Math.cos(a) * d
    if (i + 1 < samples) trail.push({ x, z })
  }
  return { action: 'walk', to: { x, z }, trail }
}

export class Steering {
  private down = new Set<Direction>()
  private start = 0
  private axis = 0
  private offset = 0
  private curving = false
  private hold = false
  private last?: Motion

  clear() {
    const moving = this.down.size > 0 && this.last !== 'stop'
    this.down.clear()
    this.curving = false
    this.last = undefined
    return moving
  }
  change(key: Direction, pressed: boolean, p: Body, tick: number, hold = false) {
    if (pressed === this.down.has(key)) return
    if (!this.down.size) {
      this.start = tick
      this.hold = hold
      this.axis = p.yaw
      this.offset = 0
    }
    if (pressed) this.down.add(key)
    else this.down.delete(key)
    if (!this.down.size) {
      const stop = tick - this.start >= tap && this.last !== 'stop'
      this.clear()
      if (stop) return 'stop'
      return
    }
    return this.next(p, tick, true)
  }
  next(p: Body, tick: number, changed = false): Motion | undefined {
    if (!this.down.size) return
    const duration = tick - this.start
    if (!changed) {
      const last = this.last
      // Renew before the current stride brakes. Standing up or making
      // contact with a barrier takes precedence over key repeats.
      if (
        !last ||
        last === 'stop' ||
        duration < tap ||
        p.queue.length ||
        p.active?.command.action === 'stand' ||
        p.active?.blocked
      )
        return
      if (last.action === 'walk') {
        if (distance(p, last.to) > 0.39) return
      } else if (Math.abs(angle(p.yaw - last.yaw)) > 0.08) return
    }
    const axis = (a: Direction, b: Direction) => Number(this.down.has(a)) - Number(this.down.has(b))
    const left = axis('a', 'd'),
      forward = axis('w', 's'),
      turn = axis('q', 'e')
    if (this.hold && (left || forward)) {
      const unit = (duration < tap ? 0.36 : 0.75) / Math.hypot(left, forward)
      const motion = directStep(p, left * unit, forward * unit)
      if (motion?.action !== 'walk') return
      this.last = motion
      return motion
    }
    if (this.curving) this.axis = angle(p.yaw - this.offset)
    this.curving = turn !== 0
    if (left || forward) {
      this.offset = Math.atan2(left, forward)
      this.last = walk(p, this.axis + this.offset, turn, duration < tap ? 0.48 : 0.87)
    } else if (turn) {
      this.offset = 0
      this.last = { action: 'turn', yaw: angle(p.yaw + (turn * Math.PI) / 6) }
    } else this.last = 'stop'
    return this.last
  }
}
