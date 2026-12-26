import { angle, distance } from '../core/plan.ts'
import { hz, type Body, type XYZ } from '../world/types.ts'

// A footfall can start a look. It says nothing about who is still there.
// Only local routines with supplied lines use this check. It never selects
// dialogue for a model or assumes that a bystander heard or understood it.
export class Remarks {
  private said = new Map<string, number>()
  private pending?: { start: number; text: string; earlier?: { point: XYZ; tick: number } }

  private readonly lines: readonly string[]
  constructor(lines: readonly string[] = []) {
    this.lines = lines
  }

  get looking() {
    return !!this.pending
  }

  clear() {
    this.pending = undefined
  }

  remember(text: string, tick: number) {
    if (this.lines.includes(text)) this.said.set(text, tick)
  }

  consider(tick: number, choice: number) {
    const options = this.lines.filter(
      (line) => tick - (this.said.get(line) ?? -Infinity) >= 120 * hz,
    )
    const text = options[Math.floor(choice * options.length)]
    this.pending = text ? { start: tick, text } : undefined
    return !!text
  }

  // Use the same head-height edges as passing glances. A single frame,
  // a change of focus, a far shape or a turn away can all leave us silent.
  attend(tick: number, p: Body, picture: () => XYZ | undefined) {
    const thought = this.pending
    if (!thought) return
    const busy =
      p.utterance || p.prepared || p.ear?.focus || p.recovery || p.paused || p.glance?.called
    if (busy || tick - thought.start > 4 * hz) {
      this.clear()
      return
    }
    if (p.queue.length) return
    const { active } = p
    if (active) {
      if (active.command.action === 'wait' && active.start + active.command.ticks - tick === 10) {
        const point = picture()
        if (point) thought.earlier = { point, tick }
      }
      return
    }
    this.clear()
    if (!thought.earlier || tick - thought.earlier.tick !== 10) return
    const point = picture()
    if (
      !point ||
      distance(point, thought.earlier.point) > 0.35 ||
      Math.abs(point.y - thought.earlier.point.y) > 0.2
    )
      return
    const range = distance(point, p)
    const facing = angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw - p.gaze.yaw)
    if (range < 0.66 || range > 3.25 || Math.abs(facing) > 0.66) return
    return { point, text: thought.text }
  }
}
