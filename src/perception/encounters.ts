import { distance } from '../core/plan.ts'
import { hz } from '../core/gait.ts'
import type { XYZ } from '../world/types.ts'
import { difference, type Colour } from './appearance.ts'

type Patch = { point: XYZ; tint: Colour }
type View = { tick: number; patches: Patch[] }
type Episode = {
  tick: number
  tint: Colour
  voice: boolean
  missing?: number
  away?: true
}
type Reminder = { tick: number; earlier: number; voice: boolean }
const alike = (a: Colour, b: Colour) => difference(a, b) <= 8

// A short-lived trace of two private looks. Only a tint, date and coarse
// context survive an encounter. There is no actor key, path or name.
export class Encounters {
  private last?: View
  private prior?: View
  private memories: Episode[] = []
  private reminder?: Reminder

  clearFocus() {
    this.last = this.prior = undefined
    this.reminder = undefined
    for (const memory of this.memories) delete memory.missing
  }

  see(tick: number, patches: Patch[]) {
    if (this.last && this.last.tick > tick) {
      this.clearFocus()
      this.memories = []
    }
    if (this.last?.tick !== tick) this.prior = this.last
    this.last = { tick, patches }
    this.memories = this.memories.filter((m) => tick >= m.tick && tick - m.tick < 180 * hz)
    for (const memory of this.memories) {
      if (patches.some((p) => alike(p.tint, memory.tint))) delete memory.missing
      else {
        memory.missing ??= tick
        if (tick - memory.missing >= 2 * hz) memory.away = true
      }
    }
  }
  private colour(tick: number, point: XYZ) {
    const { last, prior } = this
    if (last?.tick !== tick || !prior || tick - prior.tick < 6 || tick - prior.tick > 22) return
    const current = last.patches.filter(
      (p) => distance(p.point, point) < 0.23 && Math.abs(p.point.y - point.y) < 0.2,
    )
    if (current.length !== 1) return
    const { tint } = current[0]
    if (last.patches.filter((p) => alike(p.tint, tint)).length !== 1) return
    const before = prior.patches.filter((p) => alike(p.tint, tint))
    if (
      before.length !== 1 ||
      distance(before[0].point, point) > 0.45 ||
      Math.abs(before[0].point.y - point.y) > 0.2
    )
      return
    return tint
  }
  // A familiar voice and a single visible patch can coincide by chance.
  // This changes attention only. It cannot confer permission or identity.
  remember(tick: number, point: XYZ, voice: boolean) {
    const tint = this.colour(tick, point)
    if (!tint || (voice && (this.last!.patches.length !== 1 || this.prior!.patches.length !== 1)))
      return
    const found = this.memories.find((m) => alike(m.tint, tint))
    if (found && tick - found.tick < 4 * hz) {
      found.voice ||= voice
      return
    }
    this.memories.unshift({ tick, tint: [...tint], voice })
    this.memories.length = Math.min(this.memories.length, 12)
  }
  recall(tick: number, point: XYZ) {
    const tint = this.colour(tick, point)
    if (!tint) return
    const match = this.memories.find((m) => alike(m.tint, tint))
    if (!match?.away || tick - match.tick < 12 * hz) return
    delete match.away
    delete match.missing
    this.reminder = { tick, earlier: match.tick, voice: match.voice }
    return this.reminder
  }
  recent(tick: number) {
    if (this.reminder && tick >= this.reminder.tick && tick - this.reminder.tick < 6 * hz)
      return this.reminder
  }
}
