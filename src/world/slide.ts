// A controlled slide keeps a hand on the same patch of an object or panel.
// There is no owner change, hidden target search, inertia or edge snapping.
import { clearance, crosses, ease, mix } from '../core/plan.ts'
import { fitsOn, supports, loadAbove } from './loads.ts'
import { approach, covered, touch } from './contact.ts'
import {
  itemVolume,
  clearVolume,
  footprint,
  onGround,
  overlaps,
  obstructsSeated,
  railAxis,
  resting,
  spaceFree,
  supported,
} from './geometry.ts'
import { contactTick, slideTicks } from './types.ts'
import type { Body, Box, Emit, Failure, Manipulation, Slide, State, XYZ } from './types.ts'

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

// A hand pushes its original contact patch along the rail. The panel
// remains a real barrier at every intermediate pose, including on failure.
export function movePanel(s: State, body: Body, cmd: Manipulation, emit: Emit): Failure | null {
  const active = body.active!
  const move = active.panel!
  const panel = s.panels[move.index]
  const age = s.tick - active.start - contactTick
  if (age <= 0) return null
  const axis = railAxis(panel)
  const target = age >= move.ticks ? move.to : mix(move.from, move.to, ease(age / move.ticks))
  const at = { ...move.at, [axis]: move.at[axis] + target - move.from }
  const failure = approach(s, body, { hand: cmd.hand, at }, move.index)
  if (failure) return failure
  const span = sweep(panel, { ...panel, [axis]: target })
  if (
    !clearVolume(s, span, panel) ||
    obstructsSeated(s, span) ||
    s.people.some((p) => crosses(p, p, footprint(span, clearance))) ||
    s.items.some((i) => {
      const shape = itemVolume(s, i)
      return shape && overlaps(span, shape)
    })
  ) {
    touch(body, cmd.hand, emit, 0.7)
    return 'obstruction'
  }
  const from = { x: panel.x, y: panel.y, z: panel.z }
  panel[axis] = target
  active.contactAt = at
  emit(body, { kind: 'panel', from, to: { ...from, [axis]: target }, at })
  if (age === 1) emit(body, { kind: 'noise', sound: 'slide', at })
  if (age >= move.ticks) {
    delete active.panel
    emit(body, { kind: 'door', open: cmd.action === 'open', at })
  }
  return null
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
  const tree = supports(s)
  if (!tree) return 'obstruction'
  const parent = tree.base.get(load)
  const group = loadAbove(tree, load)
  const block = () => {
    touch(body, cmd.hand, emit, 0.8)
    return 'obstruction' as const
  }
  // On a portable base, the complete stroke must stay within its top.
  // A group travels together, with no intervening detach or new ownership.
  if (
    parent
      ? !fitsOn(resting(parent)!, span) || !clearVolume(s, span)
      : !supported(s, span) || !continuous(s, from, next)
  )
    return block()
  if (group.size > 1 && !parent && !onGround(s, span) && !s.tables.some((t) => fitsOn(t, span)))
    return block()
  const updates = []
  for (const item of group) {
    if (!('at' in item.location)) return block()
    const old = resting(item)!
    const at =
      item === load
        ? target
        : { x: old.x + (target.x - from.x), y: old.y, z: old.z + (target.z - from.z) }
    const swept = item === load ? span : sweep(old, { ...old, ...at })
    if (
      !spaceFree(s, swept, item, group) ||
      covered(s, swept, swept.depth, swept.height) ||
      (item !== load && !clearVolume(s, swept))
    )
      return block()
    updates.push({ item, at, from: item.location })
  }
  const first = slide.progress === 0
  // Complete all clearance tests before moving any member for this tick.
  for (const { item, at, from } of updates) {
    emit(body, { kind: 'shift', item: item.id, from, to: { at }, first })
    item.location = { at }
  }
  active.contactAt = at
  slide.progress = progress
  if (first) emit(body, { kind: 'noise', sound: 'slide', at })
  if (progress >= 1) {
    delete active.slide
    touch(body, cmd.hand, emit, 0)
  }
  return null
}
