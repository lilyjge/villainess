import { scaleOf } from '../core/body.ts'
import { carryPose, gripPairs, nearTorso, opposite } from './change.ts'
import { assembly, freeHand, holdLevel, mass, sameGrip, type Pieces } from './cargo.ts'
import { stack, supports, topsAt, underPressure, loadAbove } from './loads.ts'
import { extent, onSolid } from './orientation.ts'
import { asleep } from './rigid.ts'
import { aimGrip } from './bend.ts'
import { torso, shoulderAt } from './posture.ts'
import { clearance, crosses, distance } from '../core/plan.ts'
import {
  atGrip,
  itemVolume,
  handMass,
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
  supported,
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

// Transfer exactly one grip. The supported pieces travel with it and
// keep individual locations in the evidence ledger, without extra grasps.
export function transfer(body: Body, item: Item, to: Location, emit: Emit, pieces?: Pieces) {
  const from = item.location
  delete item.momentum
  delete item.supportVelocity
  item.location = to
  const c = body.active?.command
  emit(body, {
    kind: 'transfer',
    item: item.id,
    from,
    to,
    ...(c?.action === 'release'
      ? { release: c.power ? ('toss' as const) : ('drop' as const) }
      : {}),
  })
  if (pieces && pieces.size > 1) {
    const root = pieces.get(item)!
    if ('owner' in to) holdLevel(body, to.hand, root, item)
    for (const [piece, b] of pieces) {
      if (piece === item) continue
      const prior = piece.location
      const next: Location =
        'at' in to
          ? { at: { x: b.x, y: b.y, z: b.z } }
          : { ...to, loadOffset: { x: b.x - root.x, y: b.y - root.y, z: b.z - root.z } }
      delete piece.momentum
      piece.location = next
      emit(body, { kind: 'transfer', item: piece.id, from: prior, to: next, via: item.id })
    }
  }
  if ('owner' in to) {
    body.last = 'grasp'
    touch(
      body,
      to.hand,
      emit,
      Math.min(1, 0.35 + (pieces ? mass(pieces) : item.kg) / body.lift),
      true,
    )
  } else {
    body.last = 'release'
    if ('owner' in from) {
      freeHand(body, from.hand)
      touch(body, from.hand, emit, 0)
    }
  }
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
  if (
    body.support &&
    at.y < body.support.height + 0.18 * scaleOf(body) &&
    forward < 0.54 * scaleOf(body)
  )
    return 'blocked motion'
  const reach = body.bend ? Math.min(0.6 * scaleOf(body), body.reach) : body.reach
  if (
    forward < -0.05 * scaleOf(body) ||
    Math.hypot(distance(shoulder, at), at.y - shoulder.y) > reach
  )
    return 'out of reach'
  if (
    throughWall(shoulder, at, s) ||
    s.people.some(
      (p) =>
        p !== body &&
        ((p.support && obstructs(shoulder, at, seatedVolume(p, p.support.height))) ||
          crosses(shoulder, at, {
            left: p.x - 0.16 * scaleOf(p),
            right: p.x + 0.16 * scaleOf(p),
            far: p.z - 0.14 * scaleOf(p),
            near: p.z + 0.14 * scaleOf(p),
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
  if (forward < 0.02 || length < 0.29 * scaleOf(body)) return 'out of reach'
  for (
    let r = Math.min(length - 0.07, body.reach * 0.87, 0.59 * scaleOf(body));
    r >= 0.21 * scaleOf(body);
    r -= 0.03
  ) {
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
        const b = itemVolume(s, i)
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
      (obstructsSeated(s, door) ||
        (s.carryLoads &&
          s.items.some((i) => {
            const b = itemVolume(s, i)
            return b && overlaps(door, b)
          })) ||
        s.people.some((p) => crosses(p, p, footprint(door, clearance))))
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
      const b = itemVolume(s, item)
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

function canGrip(body: Body, item: Item, kg = item.kg) {
  return item.grip <= body.span && kg <= body.lift + 1e-9
}

function clearOffer(s: State, giver: Body, pieces: Pieces, changing = false) {
  const group = new Set(pieces.keys())
  for (const [item, b] of pieces) {
    if (
      b.y < 0 ||
      !clearVolume(s, b) ||
      !spaceFree(s, b, item, group, changing ? giver : undefined)
    )
      return false
    for (const p of s.people) {
      if (
        overlaps(
          b,
          changing && p === giver
            ? nearTorso(p)
            : {
                x: p.x,
                z: p.z,
                y: 0,
                width: 0.32 * scaleOf(p),
                height: 1.68 * scaleOf(p),
                depth: 0.28 * scaleOf(p),
              },
        )
      )
        return false
      const c = p.active?.command
      if (
        p === giver ||
        c?.action !== 'offer' ||
        !p.active?.committed ||
        p.active.released !== undefined
      )
        continue
      const other = held(s, p, c.hand)
      if (other)
        for (const box of assembly(s, other, atGrip(other, c.at)).values())
          if (overlaps(b, box)) return false
    }
  }
  return true
}

function accessible(body: Body, hand: Hand, at: XYZ, target: Item, all: Pieces) {
  if (all.size <= 1) return true
  const shoulder = shoulderAt(body, hand)
  for (const [other, b] of all)
    if (other !== target && (contains(b, at, tolerance) || obstructs(shoulder, at, b))) return false
  return true
}

// A change of hands uses the properties of the item already held. The
// initial plan checks whether there is a second grip on an exposed part.
// A later change in the world can still prevent the transfer at contact.
export function startChange(s: State, p: Body, hand: Hand): Failure | null {
  const root = held(s, p, hand)
  if (!root) return 'empty hand'
  const other = opposite(hand)
  if (held(s, p, other)) return 'occupied'
  const rest = p.steady?.[hand] ?? carryPose(p, hand)
  const pieces = assembly(s, root, atGrip(root, rest))
  if (!canGrip(p, root, mass(pieces))) return 'grip'
  if (!clearOffer(s, p, pieces, true)) return 'blocked motion'
  let why: Failure = 'grip'
  for (const { points } of gripPairs(p, hand, root, pieces.size > 1)) {
    const fail =
      approach(s, p, { hand, at: points[hand] }) ??
      approach(s, p, { hand: other, at: points[other] })
    if (fail) {
      why = fail
      continue
    }
    const onTarget = assembly(s, root, atGrip(root, points[hand]))
    if (!accessible(p, other, points[other], root, onTarget)) {
      why = 'obstruction'
      continue
    }
    p.active!.change = points
    const diameter = shaft(root)
    if (diameter) p.active!.shaft = diameter
    ;(p.steady ??= {})[hand] = rest
    if (s.followHand && !p.fixation)
      p.fixation = { target: points[hand], until: s.tick + contactTick + 10 }
    return null
  }
  return why
}

export function changeHands(s: State, p: Body, hand: Hand, emit: Emit): Failure | null {
  const points = p.active!.change
  const other = opposite(hand)
  const root = held(s, p, hand)
  if (!root) return 'empty hand'
  if (held(s, p, other)) return 'occupied'
  if (!points || !p.steady?.[hand] || !sameGrip(p, hand, points[hand])) return 'blocked motion'
  const fail =
    approach(s, p, { hand, at: points[hand] }) ?? approach(s, p, { hand: other, at: points[other] })
  if (fail) return fail
  const box = atGrip(root, points[hand])
  const pieces = assembly(s, root, box)
  if (!canGrip(p, root, mass(pieces))) return 'grip'
  if (
    !clearOffer(s, p, pieces, true) ||
    !contains(box, points[other], tolerance) ||
    !accessible(p, other, points[other], root, pieces)
  )
    return 'blocked motion'
  anchor(p, root, points[other], box)
  transfer(p, root, { owner: p.id, hand: other }, emit, pieces)
  freeHand(p, hand)
  holdLevel(p, other, box, root)
  touch(p, hand, emit, 0)
  return null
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
    (body.bend || body.steady?.[hand]) && action === 'place'
      ? { hand, at: aimGrip(s, body, cmd) }
      : cmd,
  )
  if (failure) {
    if (failure === 'blocked motion') touch(body, hand, emit, 0.45)
    return failure
  }
  if (action === 'open' || action === 'close') return operate(s, body, cmd, emit)
  if (action === 'offer') {
    if (
      !sameGrip(body, hand, at) ||
      (cmd.holdTicks !== undefined &&
        load &&
        !clearOffer(s, body, assembly(s, load, atGrip(load, at))))
    ) {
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
      const offered = held(s, giver, offer.hand)
      if (!offered || !sameGrip(giver, offer.hand, offer.at)) continue
      const assemblyBox = atGrip(offered, offer.at)
      const all = assembly(s, offered, assemblyBox)
      let item = offered,
        box = assemblyBox
      let pieces = all
      if (offer.holdTicks !== undefined) {
        const age = s.tick - giver.active.start
        if (age <= contactTick || age >= contactTick + offer.holdTicks) continue
        // One can take the offered surface or lift an accessible piece
        // from it. Nothing moves on a refusal or a miss.
        const hit = [...all].find(([, b]) => contains(b, at, tolerance))
        if (!hit) continue
        ;[item, box] = hit
        if (item !== offered) {
          const tree = stack(all, new Set([offered]))
          if (!tree) return 'obstruction'
          pieces = new Map([...loadAbove(tree, item)].map((child) => [child, all.get(child)!]))
        }
        if (!accessible(body, hand, at, item, all)) {
          touch(body, hand, emit, 0.48)
          return 'obstruction'
        }
        if (!clearOffer(s, giver, all)) return 'blocked motion'
      } else if (Math.hypot(distance(offer.at, at), offer.at.y - at.y) > 0.055) continue
      if (!canGrip(body, item, mass(pieces))) return 'grip'
      if (offer.holdTicks !== undefined) {
        // Preserve the base as the object changes hands. Each person may
        // take a different part of the same object.
        anchor(body, item, at, box)
        if (shaft(item) && item === offered) giver.active.shaft = item.width
        if (item === offered) giver.active.released = s.tick
      }
      transfer(body, item, { owner: body.id, hand }, emit, pieces)
      if (item === offered) {
        freeHand(giver, offer.hand)
        touch(giver, offer.hand, emit, 0)
        giver.last = 'release'
      } else {
        if (all.size - pieces.size === 1) freeHand(giver, offer.hand)
        touch(
          giver,
          offer.hand,
          emit,
          Math.min(1, 0.35 + handMass(s, giver, offer.hand) / giver.lift),
          true,
        )
        giver.last = 'contact'
      }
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
    const b = { ...load, ...extent(load), ...base }
    if (!sameGrip(body, hand, aimGrip(s, body, cmd))) return 'blocked motion'
    const pieces = assembly(s, load, b)
    const members = new Set(pieces.keys())
    for (const [item, box] of pieces)
      if (covered(s, box, box.depth, box.height) || !spaceFree(s, box, item, members))
        return 'blocked motion'
    const tree = supports(s, pieces)
    if (!tree) return 'no support'
    if (underPressure(s, tree, load)) return 'obstruction'
    if (shaft(load)) body.active!.shaft = load.width
    body.active!.grip = load.anchor ?? { x: 0, y: load.height, z: 0 }
    transfer(body, load, { at: base }, emit, pieces)
    emit(body, { kind: 'noise', sound: 'knock', at: base })
    return null
  }
  if (covered(s, at, 0, 0)) {
    touch(body, hand, emit, 0.38)
    return 'blocked motion'
  }
  const item = s.items.find((i) => {
    const box = resting(i)
    return box && contains(box, at, tolerance) && (!i.rotation || onSolid(i, box, at, tolerance))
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
  if (item.momentum && !asleep(item.momentum)) return 'miss'
  const b = resting(item)!
  if (covered(s, b, b.depth, b.height)) return 'blocked motion'
  const tree = supports(s)
  if (
    !tree ||
    underPressure(s, tree, item) ||
    (!s.carryLoads && cmd.action !== 'slide' && loadAbove(tree, item).size > 1)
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
    if (item.momentum && (!supported(s, b) || !spaceFree(s, b, item))) return 'obstruction'
    delete item.momentum
    body.active!.slide = { item: item.id, origin: { x: b.x, y: b.y, z: b.z }, progress: 0 }
    return null
  }
  const pieces: Pieces = new Map(
    [...loadAbove(tree, item)].map((other) => [other, resting(other)!]),
  )
  if (!accessible(body, hand, at, item, pieces)) {
    touch(body, hand, emit, 0.48)
    return 'obstruction'
  }
  if (!canGrip(body, item, mass(pieces))) {
    touch(body, hand, emit, 0.38)
    return 'grip'
  }
  anchor(body, item, at, b)
  transfer(body, item, { owner: body.id, hand }, emit, pieces)
  return null
}
