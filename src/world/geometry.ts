import { scaleOf } from '../core/body.ts'
import {
  angle,
  architecture,
  clearance,
  crosses,
  distance,
  hall,
  navigation,
  rect,
  segmentDistance,
} from '../core/plan.ts'
import { extent } from './orientation.ts'
import { seatBack, torso } from './posture.ts'
import type { Point, Rect } from '../core/plan.ts'
import type { Body, Box, Chest, Hand, Item, Panel, Room, State, XYZ } from './types.ts'

const eps = 1e-6
export const top = (b: Box) => b.y + b.height
export const footprint = (b: Box, padding = 0) =>
  rect(b.x, b.z, b.width + 2 * padding, b.depth + 2 * padding)
export const contains = (b: Box, p: XYZ, tolerance = 0) =>
  Math.abs(p.x - b.x) <= b.width / 2 + tolerance &&
  Math.abs(p.z - b.z) <= b.depth / 2 + tolerance &&
  p.y >= b.y - tolerance &&
  p.y <= top(b) + tolerance

export const railAxis = (p: Panel) => (p.width >= p.depth ? 'x' : 'z')
export function validRail(p: Panel) {
  if (p.rail === undefined) return true
  if (!p.rail || p.open !== undefined) return false
  const { closed, opened, pull } = p.rail
  if (
    pull !== undefined &&
    (!Number.isFinite(pull) || pull < 0.03 || pull > Math.max(p.width, p.depth) / 2)
  )
    return false
  return (
    [closed, opened].every(Number.isFinite) &&
    Math.abs(opened - closed) > 0.001 &&
    p[railAxis(p)] >= Math.min(closed, opened) &&
    p[railAxis(p)] <= Math.max(closed, opened)
  )
}

export function navigationFor(room: Room, contacts?: readonly Rect[]) {
  const fixed = [
    ...room.tables,
    ...room.cases,
    ...room.panels.filter((p) => p.open === undefined && !p.rail),
  ]
  const obstacles = fixed.map((b) => footprint(b))
  if (room.floor) {
    if (room.westRooms) throw Error('Use a floor plan or the built-in rooms')
    return navigation(obstacles, clearance, room.floor, contacts)
  }
  const walls = Object.values(architecture).filter(
    (r) => !room.westRooms || r !== architecture.rooms,
  )
  return navigation([...walls, ...obstacles], clearance, room.courtBounds, contacts)
}

function panelContact(s: State, actor: Point, to: Point) {
  for (const p of s.panels) {
    if (p.open !== false && !p.rail) continue
    const r = footprint(p, clearance)
    if (crosses(actor, to, r)) return r
  }
}
export function blockedByPanel(s: State, actor: Point, to: Point) {
  return !!panelContact(s, actor, to)
}
export function obstacleAtStep(s: State, actor: Point, to: Point) {
  const panel = panelContact(s, actor, to)
  if (panel) return panel
  if (s.lowReach)
    for (const i of s.items) {
      const b = resting(i)
      if (!b || Math.abs(b.y) >= eps) continue
      const r = footprint(b, groundClearance)
      // A falling item can settle under the edge of a robe. Do not trap
      // the walker inside the clearance margin when backing away.
      if (i.momentum && crosses(actor, actor, r)) {
        const dx = actor.x - b.x,
          dz = actor.z - b.z
        if ((to.x - actor.x) * dx + (to.z - actor.z) * dz >= 0) continue
      }
      if (crosses(actor, to, r)) return r
    }
}
export function blocksStep(s: State, actor: Body, to: Point) {
  if (obstacleAtStep(s, actor, to)) return true
  if (
    s.carryLoads &&
    s.items.some((i) => {
      const l = i.location
      if (!('owner' in l) || l.owner === actor.id || l.loadOffset) return false
      const b = carriedBox(s, i)
      return (
        b && b.y < 1.68 * scaleOf(actor) && crosses(actor, to, footprint(b, 0.16 * scaleOf(actor)))
      )
    })
  )
    return true
  // Sweep the leg of this tick against each occupied disc. Earlier moves have
  // already committed in stable seat order. Never tunnel through a waiting body.
  const crowded = (other: Point) => segmentDistance(actor, to, other) < clearance * 2
  return s.people.some(
    (other) => other !== actor && (crowded(other) || (other.support && crowded(seatCenter(other)))),
  )
}

function seatCenter(p: Body) {
  return {
    x: p.x - seatBack * scaleOf(p) * Math.sin(p.yaw),
    z: p.z - seatBack * scaleOf(p) * Math.cos(p.yaw),
  }
}

export function seatedVolume(p: Body, height: number): Box {
  const side = Math.abs(Math.sin(p.yaw)) > 0.5
  const back = seatCenter(p)
  const size = scaleOf(p)
  const inset = 0.19 * size
  return {
    x: back.x + inset * Math.sin(p.yaw),
    z: back.z + inset * Math.cos(p.yaw),
    y: height,
    height: 1.75 * size - height,
    width: (side ? 0.74 : 0.5) * size,
    depth: (side ? 0.5 : 0.74) * size,
  }
}
// The envelope used for people walking past a seat includes the
// sitter's lap. A load under that person's control can move above
// the knees, but cannot pass through the trunk.
export function hitsSitter(p: Body, b: Box, carrier?: Body) {
  if (!p.support || !overlaps(b, seatedVolume(p, p.support.height))) return false
  if (p !== carrier || b.y < p.support.height + 0.18) return true
  const { x, z } = torso(p, 1.22)
  return overlaps(b, {
    x,
    z,
    y: p.support.height,
    width: 0.32 * scaleOf(p),
    height: 1.22 * scaleOf(p),
    depth: 0.28 * scaleOf(p),
  })
}
export function obstructsSeated(room: Room, b: Box, carrier?: Body) {
  return 'people' in room && (room as State).people.some((p) => hitsSitter(p, b, carrier))
}

export function inFront(body: Body, lateral: number, y: number, forward: number): XYZ {
  const c = Math.cos(body.yaw),
    s = Math.sin(body.yaw)
  return { x: body.x + c * lateral + s * forward, y, z: body.z - s * lateral + c * forward }
}

// Recompute the angle to an earlier point as the observer moves. There is
// deliberately no lookup of the person or item that occupied the point.
export function bearingTo(p: Body, point: XYZ) {
  const eye = torso(p, 1.596)
  return {
    yaw: angle(Math.atan2(point.x - eye.x, point.z - eye.z) - p.yaw),
    pitch: Math.atan2(eye.y - point.y, distance(eye, point)),
  }
}

export function held(room: Room, body: Body, hand: Hand) {
  return room.items.find(
    ({ location: l }) =>
      'owner' in l && l.owner === body.id && l.hand === hand && l.loadOffset === undefined,
  )
}

// Furniture contacts and hand contacts share the same boxes. A loose
// prop with no simulated grip trajectory still follows the rig.
export function itemVolume(room: Room, item: Item) {
  return resting(item) ?? ('people' in room ? carriedBox(room as State, item) : null)
}
export function carriedBox(s: State, item: Item): Box | null {
  const l = item.location
  if (!('owner' in l)) return null
  const p = s.people.find((person) => person.id === l.owner)
  const at = p?.steady?.[l.hand]
  if (!p || !at) return null
  const root = l.loadOffset ? held(s, p, l.hand) : item
  if (!root) return null
  const b = atGrip(root, at)
  return l.loadOffset ? offsetBox(item, b, l.loadOffset) : b
}
export function offsetBox(item: Item, base: XYZ, offset: XYZ): Box {
  const { width, depth, height } = extent(item)
  return { width, depth, height, x: base.x + offset.x, y: base.y + offset.y, z: base.z + offset.z }
}
export function handMass(s: State, body: Body, hand: Hand) {
  const root = held(s, body, hand)
  if (!root) return 0
  if (!body.steady?.[hand]) return root.kg
  let mass = root.kg
  for (const item of s.items) {
    const l = item.location
    if ('owner' in l && l.owner === body.id && l.hand === hand && l.loadOffset) mass += item.kg
  }
  return mass
}

export function resting(item: Item): Box | null {
  const { location } = item
  return 'at' in location ? { ...extent(item), ...location.at } : null
}

export function caseParts(c: Chest): Box[] {
  const r = c.rim
  const parts: Box[] = [{ ...c, height: r }]
  for (const side of [-1, 1]) {
    parts.push({ ...c, x: c.x + (side * (c.width - r)) / 2, width: r })
    parts.push({ ...c, z: c.z + (side * (c.depth - r)) / 2, depth: r, width: c.width - 2 * r })
  }
  return parts
}

// Hinge at the back lip, local +Z towards the free edge when closed.
export function lidPoint(c: Chest, local: XYZ): XYZ {
  const cos = Math.cos(c.angle),
    sin = Math.sin(c.angle)
  return {
    x: c.x + local.x,
    y: top(c) + cos * local.y + sin * local.z,
    z: c.z - c.depth / 2 - sin * local.y + cos * local.z,
  }
}

export function onLid(c: Chest, at: XYZ, tolerance: number) {
  const cos = Math.cos(c.angle),
    sin = Math.sin(c.angle)
  const dy = at.y - top(c),
    dz = at.z - (c.z - c.depth / 2)
  const local = { x: at.x - c.x, y: dy * cos - dz * sin, z: dy * sin + dz * cos }
  if (
    Math.abs(local.x) > c.width / 2 + tolerance ||
    local.y < -tolerance ||
    local.y > c.rim + tolerance ||
    local.z < -tolerance ||
    local.z > c.depth + tolerance
  )
    return null
  return local
}

// In a YZ section the underside swings on a radius equal to the case depth.
// The highest, nearest corner in the sweep fixes the minimum closing angle.
// This is continuous contact, even for an obstruction thinner than one tick.
export function stopAngle(c: Chest, b: Box) {
  const rise = top(b) - top(c)
  const run = Math.max(0, b.z - b.depth / 2 - (c.z - c.depth / 2))
  if (
    rise <= eps ||
    Math.abs(c.x - b.x) >= (c.width + b.width) / 2 ||
    b.z + b.depth / 2 <= c.z - c.depth / 2 ||
    run >= c.depth
  )
    return 0
  const arc = Math.acos(run / c.depth)
  if (b.y > top(c) + Math.sin(arc) * c.depth) return 0
  return Math.min(arc, Math.atan2(rise, run))
}

function fitsOpening(c: Chest, b: Box) {
  return (
    Math.abs(c.x - b.x) + b.width / 2 <= c.width / 2 - c.rim + eps &&
    Math.abs(c.z - b.z) + b.depth / 2 <= c.depth / 2 - c.rim + eps
  )
}
export function enclosed(c: Chest, b: Box) {
  return fitsOpening(c, b) && b.y >= c.y + c.rim - eps && top(b) <= top(c) + eps
}

export function overlaps(a: Box, b: Box) {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 - eps &&
    Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 - eps &&
    top(a) > b.y + eps &&
    top(b) > a.y + eps
  )
}

export function clearVolume(room: Room, b: Box, except?: Panel) {
  const solid = [
    ...room.tables,
    ...room.panels.filter((p) => !p.open && p !== except),
    ...room.cases.flatMap(caseParts),
  ]
  if (solid.some((part) => overlaps(b, part))) return false
  return !room.cases.some((c) => stopAngle(c, b) > c.angle + eps)
}

// A movable floor load can obstruct the next step. Keep it out of the
// static navigation graph, so moving the item has immediate physical effect.
const groundClearance = 0.245
export function onGround(room: Room, b: Box) {
  if (!room.lowReach || Math.abs(b.y) >= eps) return false
  const floor = room.floor ?? room.courtBounds ?? hall.bounds
  const box = footprint(b)
  if (
    box.left < floor.left ||
    box.right > floor.right ||
    box.near > floor.near ||
    box.far < floor.far
  )
    return false
  if (
    !room.floor &&
    Object.values(architecture).some(
      (r) =>
        !(room.westRooms && r === architecture.rooms) &&
        box.right > r.left &&
        box.left < r.right &&
        box.near > r.far &&
        box.far < r.near,
    )
  )
    return false
  return true
}

// A rigid load needs support under its centre or a bridge spanning both lips.
export function supported(room: Room, b: Box) {
  if (!clearVolume(room, b)) return false
  if (onGround(room, b)) return true
  if (room.tables.some((t) => Math.abs(top(t) - b.y) < eps && contains(t, b, eps))) return true
  return room.cases.some((c) => {
    if (Math.abs(c.y + c.rim - b.y) < eps) return fitsOpening(c, b)
    if (Math.abs(top(c) - b.y) > eps || !contains(c, b, eps)) return false
    const dx = Math.abs(b.x - c.x),
      dz = Math.abs(b.z - c.z)
    return (
      dx >= c.width / 2 - c.rim ||
      dz >= c.depth / 2 - c.rim ||
      b.width / 2 - dx > c.width / 2 - c.rim ||
      b.depth / 2 - dz > c.depth / 2 - c.rim
    )
  })
}

export function shaft(item: Item) {
  return (!item.rotation || Math.hypot(item.rotation.x, item.rotation.z) < 1e-5) &&
    item.shape === 'cylinder' &&
    item.width >= 0.01 &&
    item.width <= 0.02 &&
    item.height >= 4 * item.width
    ? item.width
    : undefined
}

export function gripAnchor(item: Item) {
  return item.anchor ?? { x: 0, y: extent(item).height, z: 0 }
}

export function atGrip(item: Item, at: XYZ): Box {
  const { width, height, depth } = extent(item)
  const grip = gripAnchor(item)
  return { width, height, depth, x: at.x - grip.x, y: at.y - grip.y, z: at.z - grip.z }
}

export function spaceFree(
  room: Room,
  b: Box,
  except: Item,
  moving?: ReadonlySet<Item>,
  carrier?: Body,
) {
  return (
    !(
      room.lowReach &&
      Math.abs(b.y) < eps &&
      'people' in room &&
      (room as State).people.some((p) => crosses(p, p, footprint(b, groundClearance)))
    ) &&
    !obstructsSeated(room, b, carrier) &&
    !room.items.some((i) => {
      const other = itemVolume(room, i)
      // The rigid solver allows a thin compression layer at a resting
      // contact. Do not count it as an obstruction to placing a support.
      if (room.loadDynamics && i.momentum && other && other.y >= top(b) - 0.0005) return false
      return i !== except && !moving?.has(i) && other && overlaps(b, other)
    })
  )
}

export function throughWall(a: Point, b: Point, room?: Room) {
  if (room?.floor) return false // custom walls are physical panels
  if (!room?.westRooms && crosses(a, b, architecture.rooms)) return true
  const { arch } = hall
  const t = (arch.z - a.z) / (b.z - a.z)
  return (
    t > 0 &&
    t < 1 &&
    Math.abs(a.x + (b.x - a.x) * t - arch.x) >
      Math.sqrt(arch.radius ** 2 - (1.55 - arch.center) ** 2)
  )
}

// Segment against the actual vertical extent of a barrier. A sleeve can reach
// over a low wall without reaching through a standing screen.
export function obstructs(a: XYZ, b: XYZ, box: Box) {
  const dy = b.y - a.y
  if (Math.abs(dy) < eps) return a.y >= box.y && a.y <= top(box) && crosses(a, b, footprint(box))
  const u = (box.y - a.y) / dy,
    v = (top(box) - a.y) / dy
  const lo = Math.max(0, Math.min(u, v)),
    hi = Math.min(1, Math.max(u, v))
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
  return lo <= hi && crosses(at(lo), at(hi), footprint(box))
}
