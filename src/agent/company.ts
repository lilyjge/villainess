import { angle, distance } from '../core/plan.ts'
import type { Projections } from '../perception/projection.ts'
import { hz, type Body, type XYZ } from '../world/types.ts'
import type { World } from '../world/world.ts'
import { beginFollowing, renew } from './follow.ts'

type Glimpse = { tick: number; point: XYZ }

// Compare two privately reconstructed positions. A still figure,
// oncoming walker or someone crossing the route does not qualify.
export function sameWay(p: Pick<Body, 'x' | 'z' | 'yaw'>, before: Glimpse, now: Glimpse) {
  const q = now.point
  const dt = (now.tick - before.tick) / hz
  if (dt < 0.24 || dt > 0.5 || Math.abs(q.y - before.point.y) > 0.19) return false
  const pace = distance(q, before.point) / dt
  const bearing = Math.atan2(q.x - p.x, q.z - p.z)
  const heading = Math.atan2(q.x - before.point.x, q.z - before.point.z)
  return (
    pace > 0.35 &&
    pace < 1.65 &&
    Math.abs(angle(heading - p.yaw)) < 0.58 &&
    Math.abs(angle(bearing - p.yaw)) < 0.62 &&
    distance(q, p) > 1.1 &&
    distance(q, p) < 5.3
  )
}

// Optional company on a routine walk. Borrow the same motion tracker
// and foot controller as a voluntary follow. Preserve the original
// destination. The visible walker may turn away, slow down or disappear.
export class Company {
  private last?: Glimpse
  private ready = 0
  private next = 0
  private variation: number
  constructor(seed: number) {
    this.variation = Math.abs(seed) % 17
  }
  clear() {
    this.last = undefined
    this.next = 0
  }
  step(
    world: World,
    p: Body,
    projections: Projections,
    due: boolean,
    hearing: boolean,
    look: () => XYZ | undefined,
  ) {
    const { tick } = world.state
    const tracker = projections.tracker(p.id)
    if (!tracker) return false
    const a = p.active
    if (p.paused?.reason === 'company') {
      const walking = a?.command.action === 'walk' && a.command.follow !== undefined
      if (walking && tick < this.next && !hearing) return false
      if (walking && !hearing && !a.blocked && tracker.walking) {
        look()
        this.next = tick + 10
        if (renew(world, p, tracker)) return true
      }
      tracker.stop()
      if (walking) world.cancel(p.id, true)
      if (p.fixation?.motion?.walking) world.releaseGaze(p.id)
      this.ready = tick + (16 + this.variation) * hz
      return world.resume(p.id)
    }
    if (!due || tick < this.ready) return false
    const old = this.last
    this.last = undefined
    if (
      hearing ||
      p.paused ||
      p.head ||
      p.fixation ||
      p.glance ||
      p.utterance ||
      p.recovery ||
      p.bend ||
      p.support ||
      p.queue.length ||
      a?.command.action !== 'walk' ||
      a.command.trail ||
      a.blocked ||
      a.order ||
      !a.path.length ||
      Math.abs(p.turn) > 1.3 ||
      p.motion < 0.45 ||
      Math.abs(p.gaze.yaw) > 0.41 ||
      p.gaze.pitch > 0.43
    )
      return false
    const point = look()
    if (!point || point.y < 1.36) return false
    this.last = { tick, point }
    if (!old || !sameWay(p, old, this.last)) return false
    const uv = projections.pixel(p.id, tick, { ...point, y: point.y - 0.31 })
    if (!uv || !world.interrupt(p.id, 'company')) return false
    this.last = undefined
    this.next = tick + 10
    if (!beginFollowing(world, p, tracker, tick, uv, 1.03 + this.variation / 64, true)) {
      this.ready = tick + hz
      world.resume(p.id)
    }
    return true
  }
}
