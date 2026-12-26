import { angle } from '../core/plan.ts'
import { type Search, contours } from './orient.ts'
import type { Surface } from './flow.ts'
import { appearance, type Landmark, width } from './relief.ts'

type Detail = NonNullable<ReturnType<typeof appearance>>
function measure(first: Detail, next: Detail) {
  const score = (dx: number, dy: number) => {
    let sum = 0,
      n = 0
    for (let y = 6; y <= 30; y++)
      for (let x = 6; x <= 20; x++) {
        const i = x + width * y,
          j = i + dx + dy * width
        const diff = Math.abs(first.shade[i] - next.shade[j])
        if (!Number.isFinite(diff)) continue
        n++
        sum += Math.min(diff, 70)
      }
    return n > 235 ? sum / n : Infinity
  }
  const base = score(0, 0)
  if (!Number.isFinite(base)) return
  if (base < 3) return { dx: 0, dy: 0, gain: 0, best: base, base }
  let best = base,
    dx = 0,
    dy = 0
  for (let x = -6; x <= 6; x++)
    for (let y = -6; y <= 6; y++) {
      if (Math.abs(x) >= 3 && Math.abs(y) >= 3) continue
      const cost = score(x, y) + 0.13 * Math.abs(x) + 0.13 * Math.abs(y)
      if (cost < best) {
        dx = x
        dy = y
        best = cost
      }
    }
  return { dx, dy, gain: base - best, best, base }
}

function centered(view: Surface, search: Search) {
  const seen = contours(view, search)
  if (seen.length !== 1 || Math.abs(angle(seen[0].bearing - search.heading)) > 0.54) return
  return seen[0]
}

export type ShortMovement = {
  start: number
  peak: number
  tick: number
  pattern: 'down and back' | 'side to side'
  where: 'ahead' | 'ahead left' | 'ahead right'
}

// Report a change of direction on the same patch. The cue cannot
// assert who moved or what was meant. Requiring a return also rejects
// most sustained turns, steps, stoops and incidental changes of light.
function excursion(samples: Detail[], where: ShortMovement['where']): ShortMovement | undefined {
  const last = samples.at(-1)!
  for (let i = samples.length - 4; i >= 0; i--) {
    const first = samples[i]
    if (first.relief < 3 || last.relief < 2 || last.tick - first.tick > 70) continue
    const end = measure(first, last)
    if (!end || end.base > 10 || end.gain > 3.5 || Math.abs(end.dx) + Math.abs(end.dy) > 1) continue
    const sides: number[] = []
    let dip: { gain: number; tick: number } | undefined
    let side: { gain: number; tick: number } | undefined
    for (const sample of samples.slice(i + 1, -1)) {
      const metric = measure(first, sample)
      if (!metric || metric.best > 17 || metric.gain < 4.2 || metric.base < end.base * 1.5 + 2)
        continue
      const { dx, dy, gain } = metric
      if (Math.abs(dy) <= 1 && Math.abs(dx) >= 1) {
        sides.push(dx)
        if (!side || gain > side.gain) side = { gain, tick: sample.tick }
      }
      if (dy <= -2 && Math.abs(dx) <= 1 && -dy <= 5 && (!dip || gain > dip.gain))
        dip = { gain, tick: sample.tick }
    }
    const low = Math.min(...sides),
      high = Math.max(...sides)
    const sweep = low < 0 && high > 0 && high - low >= 3
    if (!!dip === sweep) continue
    const peak = dip ?? side
    if (!peak || peak.gain < 5) continue
    return {
      start: first.tick,
      peak: peak.tick,
      tick: last.tick,
      pattern: dip ? 'down and back' : 'side to side',
      where,
    }
  }
}

export class BriefMotion {
  private marker?: Landmark
  private samples: Detail[] = []
  private where: ShortMovement['where'] = 'ahead'
  private after = 0
  clear() {
    this.samples.length = 0
    this.marker = undefined
  }
  get last() {
    return this.samples.at(-1)?.tick
  }
  // A local onlooker can spend one more look on a plausible contour.
  due(tick: number) {
    return this.last !== undefined && this.last + 10 === tick
  }
  observe(view: Surface, light: Uint8Array, heading: number) {
    const { tick } = view
    if (tick < this.after) return
    const mark = centered(view, { heading, side: 0, headroom: true })
    if (!mark) {
      this.clear()
      return
    }
    const origin = this.marker?.point,
      last = this.last
    if (
      !origin ||
      last === undefined ||
      tick <= last ||
      tick - last > 12 ||
      Math.hypot(mark.point.x - origin.x, mark.point.z - origin.z) > 0.095 ||
      Math.abs(mark.point.y - origin.y) > 0.11
    ) {
      this.clear()
      this.marker = mark
      const side = angle(mark.bearing - heading)
      this.where = Math.abs(side) < 0.085 ? 'ahead' : side > 0 ? 'ahead left' : 'ahead right'
    }
    const detail = appearance(view, light, this.marker!)
    if (!detail || (!this.samples.length && detail.relief < 3)) {
      this.clear()
      return
    }
    this.samples.push(detail)
    if (this.samples.length > 8) this.samples.shift()
    const cue = excursion(this.samples, this.where)
    if (cue) {
      this.after = tick + 58
      this.clear()
      return { cue, point: mark.point }
    }
  }
}
