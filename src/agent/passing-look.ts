import { angle, distance } from '../core/plan.ts'
import type { Search } from '../perception/orient.ts'
import type { Body, XYZ } from '../world/types.ts'

type Sighting = { tick: number; point: XYZ; range: number }

// Private visual attention between decisions. Two sightings of an
// approaching upright contour can draw a short glance. No list of people,
// identity, waypoints of another walker, or guarantee of mutual gaze.
export class PassingLook {
  private prior?: Sighting
  private next = 0
  private variation: number
  private offset: number
  constructor(seed: number) {
    this.variation = Math.abs(seed) % 17
    this.offset = Math.abs(seed) % 20
  }
  clear() {
    this.prior = undefined
  }
  due(tick: number) {
    // The local viewer spreads camera work across the 60 Hz clock.
    // Model-led sessions already have their own exposures.
    return tick % 20 === this.offset
  }
  observe(p: Body, tick: number, sample: (sector: Search) => XYZ | undefined) {
    const glance = p.glance
    const watching = glance?.passing !== undefined
    if (
      p.fixation ||
      (glance && !watching) ||
      p.recovery ||
      p.head ||
      p.utterance ||
      p.paused ||
      p.active?.command.action !== 'walk' ||
      !p.active.path.length ||
      p.gaze.pitch > 0.45 ||
      p.motion < 0.45 ||
      Math.abs(p.turn) > 1.6 ||
      (!watching && (tick < this.next || Math.abs(p.gaze.yaw) > 0.36 || p.active.blocked))
    ) {
      this.clear()
      return false
    }
    if (watching && tick >= glance.start + glance.passing!) return false
    const point = sample({ side: 0, heading: p.yaw + p.gaze.yaw, headroom: true })
    const range = point ? distance(p, point) : Infinity
    const direction = point ? angle(Math.atan2(point.x - p.x, point.z - p.z) - p.yaw) : Infinity
    if (watching) {
      if (
        !point ||
        range < 1.25 ||
        Math.abs(direction) > 0.78 ||
        distance(point, glance.patch!) > 0.55
      ) {
        // Lost behind an occluder, a close pass or a different contour.
        // Look ahead again without following the hidden person.
        glance.passing = Math.max(0, tick - glance.start)
      } else {
        glance.patch = { ...point }
      }
      return true
    }
    const earlier = this.prior
    this.prior = point ? { point: { ...point }, tick, range } : undefined
    if (
      !point ||
      !earlier ||
      tick - earlier.tick < 8 ||
      tick - earlier.tick > 24 ||
      range < 1.68 ||
      range > 3.85 ||
      earlier.range - range < 0.07 ||
      distance(point, earlier.point) > 0.5 ||
      Math.abs(point.y - earlier.point.y) > 0.19 ||
      Math.abs(direction) > 0.74 ||
      Math.abs(direction - p.gaze.yaw) < 0.075
    )
      return false
    p.glance = {
      start: tick,
      passing: 25 + this.variation,
      from: { ...p.gaze },
      yaw: direction,
      patch: { ...point },
    }
    this.next = tick + 192 + this.variation * 5
    this.clear()
    return true
  }
}
