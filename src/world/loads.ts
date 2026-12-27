import { clearVolume, contains, resting, supported, top } from './geometry.ts'
import type { Box, Item, Room, State, XYZ } from './types.ts'

const epsilon = 1e-6

// A flat, rigid portable top can carry a fully contained load. Reconstruct
// the links from physical contact, never an object label or a saved pointer.
export function fitsOn(base: Box, load: Box) {
  return (
    base.y < load.y &&
    Math.abs(top(base) - load.y) < epsilon &&
    Math.abs(base.x - load.x) + load.width / 2 <= base.width / 2 + epsilon &&
    Math.abs(base.z - load.z) + load.depth / 2 <= base.depth / 2 + epsilon
  )
}

type Test = { item: Item; box: Box }
export function supports(room: Room, proposed?: Test | Map<Item, Box>) {
  const boxes = new Map<Item, Box>()
  const roots = new Set<Item>()
  for (const item of room.items) {
    const box =
      (proposed instanceof Map
        ? proposed.get(item)
        : item === proposed?.item
          ? proposed.box
          : null) ?? resting(item)
    if (!box) continue
    boxes.set(item, box)
    // A free body carries its own contact state. Analytic support checks
    // still apply to a proposed placement on the same tick.
    const free =
      item.momentum && !(proposed instanceof Map ? proposed.has(item) : proposed?.item === item)
    if (free || supported(room, box)) roots.add(item)
    else if (!clearVolume(room, box)) return null
  }
  return stack(boxes, roots)
}

// The same tests apply to a pile standing on furniture and a pile moving
// with a hand. Only the source of support under the bottom piece changes.
export function stack(boxes: Map<Item, Box>, roots: ReadonlySet<Item>) {
  const base = new Map<Item, Item>()
  const mass = new Map<Item, number>()
  const items = [...boxes.keys()]
  for (const [item, box] of boxes) {
    if (roots.has(item)) continue
    const carrier = items.find((i) => i !== item && i.bearingKg && fitsOn(boxes.get(i)!, box))
    if (!carrier) return null
    base.set(item, carrier)
  }
  // Heights strictly decrease through parents, so a cycle is impossible.
  // Propagate combined mass from high to low, including all siblings.
  const ordered = [...boxes].sort((a, b) => b[1].y - a[1].y)
  for (const [item] of ordered) {
    const cargo = mass.get(item) ?? 0
    if (cargo > (item.bearingKg ?? 0) + epsilon) return null
    const total = cargo + item.kg
    mass.set(item, total)
    const carrier = base.get(item)
    if (carrier) mass.set(carrier, (mass.get(carrier) ?? 0) + total)
  }
  return { base, mass }
}

export type Supports = NonNullable<ReturnType<typeof supports>>

export function loadAbove(tree: Supports, item: Item) {
  const group = new Set([item])
  for (const base of group) {
    for (const [child, parent] of tree.base) if (parent === base) group.add(child)
  }
  return group
}

function bottom(tree: Supports, item: Item) {
  let root = item
  while (tree.base.has(root)) root = tree.base.get(root)!
  return root
}

// Reserve just the connected pile under pressure. Placing an object on
// another person's moving support must not change its load mid-stroke.
export function underPressure(s: State, tree: Supports, item: Item) {
  const root = bottom(tree, item)
  return s.people.some((p) => {
    const moving = p.active?.slide
    if (!moving) return false
    const load = s.items.find((i) => i.id === moving.item)
    return !!load && bottom(tree, load) === root
  })
}

export function topsAt(room: Room, at: XYZ, tolerance: number) {
  const planes: number[] = []
  for (const item of room.items) {
    const b = item.bearingKg && resting(item)
    if (b && contains(b, at, tolerance)) planes.push(top(b))
  }
  return planes
}
