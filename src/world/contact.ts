import { supports, topsAt, underPressure, loadAbove } from './loads.ts'
import { aimGrip } from './bend.ts'
import { torso } from './posture.ts'
import { clearance, crosses, distance } from '../core/plan.ts'
import {
  atGrip,
  clearVolume,
  contains,
  footprint,
  held,
  seatedVolume,
  obstructsSeated,
  lidPoint,
  onLid,
  obstructs,
  overlaps,
  railAxis,
  resting,
  shaft,
  spaceFree,
  stopAngle,
  throughWall,
  top,
} from './geometry.ts'
import { contactTick, hz } from './types.ts'
import type {
  Body,
  Box,
  Manipulation,
  Emit,
  Failure,
  Hand,
  Item,
  Location,
  State,
  XYZ,
} from './types.ts'

const tolerance = 0.001 // depth reconstruction and floating-point error in metres

export function touch(body: Body, hand: Hand, emit: Emit, strength: number, load = false) {
  emit(body, {
    kind: 'touch',
    touch: {
      site: hand === 'left' ? 'left hand' : 'right hand',
      direction: load ? 'down' : 'against',
      strength,
    },
  })
}

function anchor(body: Body, item: Item, at: XYZ, b: Box) {
  const diameter = shaft(item)
  if (diameter) {
    // The cue supplies the grip height. Close around the shaft without
    // moving its centre onto a visible point on its outer circumference.
    body.active!.contactAt = { x: b.x, y: at.y, z: b.z }
    item.anchor = { x: 0, y: at.y - b.y, z: 0 }
  } else item.anchor = { x: at.x - b.x, y: at.y - b.y, z: at.z - b.z }
}

function transfer(body: Body, item: Item, to: Location, emit: Emit) {
  const from = item.location
  item.location = to
  emit(body, { kind: 'transfer', item: item.id, from, to })
  if ('owner' in to) {
    body.last = 'grasp'
    touch(body, to.hand, emit, Math.min(1, 0.35 + item.kg / body.lift), true)
  } else {
    body.last = 'release'
    if ('owner' in from) touch(body, from.hand, emit, 0)
  }
}

function shoulderAt(p: Body, hand: Hand) {
  const at = torso(p, p.bend ? 1.37 : 1.35),
    side = hand === 'left' ? 0.123 : -0.123
  return { x: at.x + Math.cos(p.yaw) * side, y: at.y, z: at.z - Math.sin(p.yaw) * side }
}
export function approach(
  s: State,
  body: Body,
  cmd: Pick<Manipulation, 'at' | 'hand'>,
  moving?: number,
): Failure | null {
  const { hand, at } = cmd
  const shoulder = shoulderAt(body, hand)
  const center = torso(body, 1.35)
  const forward = (at.x - center.x) * Math.sin(body.yaw) + (at.z - center.z) * Math.cos(body.yaw)
  if (body.support && at.y < body.support.height + 0.18 && forward < 0.54) return 'blocked motion'
  const reach = body.bend ? Math.min(0.6, body.reach) : body.reach
  if (forward < -0.05 || Math.hypot(distance(shoulder, at), at.y - shoulder.y) > reach)
    return 'out of reach'
  if (
    throughWall(shoulder, at, s) ||
    s.people.some(
      (p) =>
        p !== body &&
        ((p.support && obstructs(shoulder, at, seatedVolume(p, p.support.height))) ||
          crosses(shoulder, at, {
            left: p.x - 0.16,
            right: p.x + 0.16,
            far: p.z - 0.14,
            near: p.z + 0.14,
          })),
    ) ||
    s.panels.some(
      (p, i) =>
        i !== moving && !p.open && !contains(p, at, tolerance) && obstructs(shoulder, at, p),
    ) ||
    [...s.tables, ...s.cases].some((t) => !contains(t, at, tolerance) && obstructs(shoulder, at, t))
  )
    return 'blocked motion'
  return null
}

// Indicate a fixed spot without touching it. A wall, a bystander or a
// bulky object can shorten the extension. No semantic target is inferred.
export function indicate(s: State, body: Body, hand: Hand, toward: XYZ): Failure | null {
  if (held(s, body, hand)) return 'occupied'
  const shoulder = shoulderAt(body, hand)
  const dx = toward.x - shoulder.x,
    dy = toward.y - shoulder.y,
    dz = toward.z - shoulder.z
  const length = Math.hypot(dx, dy, dz)
  const forward = dx * Math.sin(body.yaw) + dz * Math.cos(body.yaw)
  if (forward < 0.02 || length < 0.29) return 'out of reach'
  for (let r = Math.min(length - 0.07, body.reach * 0.87, 0.59); r >= 0.21; r -= 0.03) {
    const at = {
      x: shoulder.x + (r * dx) / length,
      y: shoulder.y + (r * dy) / length,
      z: shoulder.z + (r * dz) / length,
    }
    if (approach(s, body, { hand, at })) continue
    if (s.panels.some((p) => !p.open && obstructs(shoulder, at, p))) continue
    if ([...s.tables, ...s.cases].some((b) => obstructs(shoulder, at, b))) continue
    if (
      s.items.some((i) => {
        const b = resting(i)
        return b && obstructs(shoulder, at, b)
      })
    )
      continue
    body.active!.indication = at
    return null
  }
  return 'blocked motion'
}

// An approach into a case descends from above. Check the aperture at the
// closest edge of the load, including a little space for the fingers.
export function covered(s: State, at: XYZ, depth: number, height: number) {
  return s.cases.some((c) => {
    if (!contains(c, at, tolerance) || at.y >= top(c) - tolerance) return false
    const run = at.z - c.z + c.depth / 2 - depth / 2
    return run < c.depth * Math.cos(c.angle) && run * Math.tan(c.angle) < height + 0.025
  })
}

function operate(s: State, body: Body, cmd: Manipulation, emit: Emit): Failure | null {
  const { at, hand } = cmd,
    open = cmd.action === 'open'
  const door = s.panels.find((p) => (p.open !== undefined || p.rail) && contains(p, at, tolerance))
  const box = s.cases.find((c) => onLid(c, at, tolerance))
  if (!door && !box) return 'miss'
  touch(body, hand, emit, 0.32)
  body.last = 'contact'
  if (door?.rail) {
    const index = s.panels.indexOf(door)
    if (s.people.some((p) => p.active?.panel?.index === index)) return 'obstruction'
    const from = door[railAxis(door)],
      to = open ? door.rail.opened : door.rail.closed
    if (from === to) return null
    const ticks = Math.max(18, Math.ceil((Math.abs(to - from) * hz) / 0.8 - 1e-9))
    body.active!.panel = { index, from, to, ticks, at: { ...at } }
    body.active!.handEnd = contactTick + ticks + 25
  } else if (door) {
    if (door.open === open) return null
    if (
      !open &&
      (obstructsSeated(s, door) || s.people.some((p) => crosses(p, p, footprint(door, clearance))))
    )
      return 'obstruction'
    door.open = open
    emit(body, { kind: 'door', open, at })
    emit(body, { kind: 'noise', sound: 'slide', at })
  } else if (box) {
    const index = s.cases.indexOf(box)
    if (s.people.some((p) => p.active?.hinge === index)) return 'obstruction'
    body.active!.hinge = index
    body.active!.grip = onLid(box, at, tolerance)!
  }
  return null
}

// Advance a contacted lid on the world clock. Pausing leaves the hinge at its
// measured angle. A load put in the sweep mid-motion still stops it.
export function moveLid(s: State, body: Body, cmd: Manipulation, emit: Emit): Failure | null {
  const active = body.active!
  if (active.hinge === undefined) return null
  const c = s.cases[active.hinge]
  const open = cmd.action === 'open',
    goal = open ? Math.PI / 2 : 0
  const step = Math.PI / 72
  let limit = 0
  if (!open)
    for (const item of s.items) {
      const b = resting(item)
      if (b) limit = Math.max(limit, stopAngle(c, b))
    }
  c.angle = open ? Math.min(goal, c.angle + step) : Math.max(limit, c.angle - step)
  const at = lidPoint(c, active.grip!)
  active.contactAt = at
  emit(body, { kind: 'lid', angle: c.angle, at })
  if (c.angle === goal || (!open && c.angle === limit)) {
    delete active.hinge
    emit(body, { kind: 'noise', sound: 'knock', at })
    if (c.angle !== goal) {
      touch(body, cmd.hand, emit, 0.65)
      return 'obstruction'
    }
  }
  return null
}

function canGrip(body: Body, item: Item) {
  return item.grip <= body.span && item.kg <= body.lift
}

function clearOffer(s: State, giver: Body, item: Item, b: Box) {
  if (b.y < 0 || !clearVolume(s, b) || !spaceFree(s, b, item)) return false
  for (const p of s.people) {
    if (overlaps(b, { x: p.x, z: p.z, y: 0, width: 0.32, height: 1.68, depth: 0.28 })) return false
    const c = p.active?.command
    if (
      p === giver ||
      c?.action !== 'offer' ||
      !p.active?.committed ||
      p.active.released !== undefined
    )
      continue
    const other = held(s, p, c.hand)
    if (other && overlaps(b, atGrip(other, c.at))) return false
  }
  return true
}

// Contact is resolved once, with current geometry. A command contains a fixed
// point, never a tracked item or a privileged reference to a recipient.
export function contact(
  s: State,
  body: Body,
  cmd: Exclude<Manipulation, { action: 'write' }>,
  emit: Emit,
): Failure | null {
  const { action, hand, at } = cmd
  const load = held(s, body, hand)
  if (action === 'place' || action === 'offer') {
    if (!load) return 'empty hand'
  } else if (load) return 'occupied'
  const failure = approach(
    s,
    body,
    body.bend && action === 'place' ? { hand, at: aimGrip(s, body, cmd) } : cmd,
  )
  if (failure) {
    if (failure === 'blocked motion') touch(body, hand, emit, 0.45)
    return failure
  }
  if (action === 'open' || action === 'close') return operate(s, body, cmd, emit)
  if (action === 'offer') {
    if (cmd.holdTicks !== undefined && load && !clearOffer(s, body, load, atGrip(load, at))) {
      touch(body, hand, emit, 0.45)
      return 'blocked motion'
    }
    return null
  }
  if (action === 'accept') {
    for (const giver of s.people) {
      const offer = giver.active?.command
      if (
        giver === body ||
        !giver.active?.committed ||
        offer?.action !== 'offer' ||
        approach(s, giver, offer)
      )
        continue
      const item = held(s, giver, offer.hand)
      if (!item) continue
      const box = atGrip(item, offer.at)
      if (offer.holdTicks !== undefined) {
        const age = s.tick - giver.active.start
        if (
          age <= contactTick ||
          age >= contactTick + offer.holdTicks ||
          !contains(box, at, tolerance)
        )
          continue
        if (!clearOffer(s, giver, item, box)) return 'blocked motion'
      } else if (Math.hypot(distance(offer.at, at), offer.at.y - at.y) > 0.055) continue
      if (!canGrip(body, item)) return 'grip'
      if (offer.holdTicks !== undefined) {
        // Preserve the base as the object changes hands. Each person may
        // take a different part of the same object.
        anchor(body, item, at, box)
        if (shaft(item)) giver.active.shaft = item.width
        giver.active.released = s.tick
      }
      transfer(body, item, { owner: body.id, hand }, emit)
      touch(giver, offer.hand, emit, 0)
      giver.last = 'release'
      giver.revision++
      return null
    }
    return 'no offer'
  }
  if (action === 'place' && load) {
    // Accept depth-buffer roundoff on a horizontal support. Keep the
    // recorded horizontal point and never seek a different surface.
    const planes = [
      ...s.tables.filter((t) => contains(t, at, tolerance)).map(top),
      ...s.cases.filter((c) => contains(c, at, tolerance)).flatMap((c) => [c.y + c.rim, top(c)]),
    ]
    planes.push(...topsAt(s, at, tolerance))
    if (s.lowReach) planes.push(0)
    const base = { ...at, y: planes.find((y) => Math.abs(at.y - y) <= tolerance) ?? at.y }
    const b = { ...load, ...base }
    if (covered(s, base, b.depth, b.height) || !spaceFree(s, b, load)) return 'blocked motion'
    const tree = supports(s, { item: load, box: b })
    if (!tree) return 'no support'
    if (underPressure(s, tree, load)) return 'obstruction'
    if (shaft(load)) body.active!.shaft = load.width
    body.active!.grip = load.anchor ?? { x: 0, y: load.height, z: 0 }
    transfer(body, load, { at: base }, emit)
    emit(body, { kind: 'noise', sound: 'knock', at: base })
    return null
  }
  if (covered(s, at, 0, 0)) {
    touch(body, hand, emit, 0.38)
    return 'blocked motion'
  }
  const item = s.items.find((i) => {
    const box = resting(i)
    return box && contains(box, at, tolerance)
  })
  if (!item) {
    if (
      s.tables.some((t) => contains(t, at, tolerance)) ||
      s.panels.some((p) => !p.open && contains(p, at, tolerance)) ||
      s.cases.some((c) => contains(c, at, tolerance))
    )
      touch(body, hand, emit, 0.38)
    return 'miss'
  }
  const b = resting(item)!
  if (covered(s, b, b.depth, b.height)) return 'blocked motion'
  const tree = supports(s)
  if (
    !tree ||
    underPressure(s, tree, item) ||
    (cmd.action !== 'slide' && loadAbove(tree, item).size > 1)
  ) {
    touch(body, hand, emit, 0.58)
    return 'obstruction'
  }
  if (cmd.action === 'slide') {
    // Compare resistance and a one-hand force budget in kg-equivalent
    // units. Grip span limits grasping but not pressure on a surface.
    const effort = ((item.friction ?? 0.45) * tree.mass.get(item)!) / body.lift
    touch(body, hand, emit, Math.min(1, 0.3 + effort))
    body.last = 'contact'
    if (effort > 1) return 'blocked motion'
    body.active!.slide = { item: item.id, origin: { x: b.x, y: b.y, z: b.z }, progress: 0 }
    return null
  }
  if (!canGrip(body, item)) {
    touch(body, hand, emit, 0.38)
    return 'grip'
  }
  anchor(body, item, at, b)
  transfer(body, item, { owner: body.id, hand }, emit)
  return null
}
