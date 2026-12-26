// A controlled slide keeps a hand on the same patch of one resting item.
// There is no owner change, hidden target search, inertia or edge snapping.
import { ease } from '../core/plan.ts'
import { approach, covered, touch } from './contact.ts'
import { resting, spaceFree, supported } from './geometry.ts'
import { contactTick, slideTicks } from './types.ts'
import type { Body, Box, Emit, Failure, Slide, State, XYZ } from './types.ts'

// Conservative swept box over one 60 Hz interval. Even a thin obstruction
// between two sampled poses can stop the translation.
function sweep(from: Box, to: Box): Box {
  return {
    ...from,
    x: (from.x + to.x) / 2,
    z: (from.z + to.z) / 2,
    width: from.width + Math.abs(to.x - from.x),
    depth: from.depth + Math.abs(to.z - from.z),
  }
}

// A change of support under the centre can occur at any table edge,
// including a gap narrower than one step. Check each intervening interval.
function continuous(s: State, from: Box, to: Box) {
  const stops = [0, 1]
  for (const table of s.tables) {
    for (const side of [-1, 1]) {
      const u = (table.x + (side * table.width) / 2 - from.x) / (to.x - from.x)
      const v = (table.z + (side * table.depth) / 2 - from.z) / (to.z - from.z)
      if (u > 0 && u < 1) stops.push(u)
      if (v > 0 && v < 1) stops.push(v)
    }
  }
  stops.sort((a, b) => a - b)
  for (let i = 1; i < stops.length; i++) {
    const t = (stops[i - 1] + stops[i]) / 2
    if (
      !supported(s, { ...from, x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })
    )
      return false
  }
  return supported(s, to)
}

export function moveSlide(s: State, body: Body, cmd: Slide, emit: Emit): Failure | null {
  const active = body.active!
  const slide = active.slide!
  const age = s.tick - active.start - contactTick
  if (age <= 0) return null
  const load = s.items.find((i) => i.id === slide.item)
  const from = load && resting(load)
  if (!load || !from || !('at' in load.location)) return 'miss'
  const point = (at: XYZ, progress: number) => ({
    x: at.x + cmd.delta.x * progress,
    y: at.y,
    z: at.z + cmd.delta.z * progress,
  })
  const prior = point(slide.origin, slide.progress)
  if (prior.x !== from.x || prior.z !== from.z || prior.y !== from.y) return 'miss'
  const progress = ease(age / slideTicks)
  const at = point(cmd.at, progress)
  const target = point(slide.origin, progress)
  const next = { ...from, ...target }
  const span = sweep(from, next)
  const reach = approach(s, body, { ...cmd, at })
  if (reach) return reach
  if (
    !spaceFree(s, span, load) ||
    covered(s, span, span.depth, span.height) ||
    !supported(s, span) ||
    !continuous(s, from, next)
  ) {
    touch(body, cmd.hand, emit, 0.8)
    return 'obstruction'
  }
  const first = slide.progress === 0
  emit(body, { kind: 'shift', item: load.id, from: load.location, to: { at: target }, first })
  load.location = { at: target }
  active.contactAt = at
  slide.progress = progress
  if (first) emit(body, { kind: 'noise', sound: 'slide', at })
  if (progress >= 1) {
    delete active.slide
    touch(body, cmd.hand, emit, 0)
  }
  return null
}
