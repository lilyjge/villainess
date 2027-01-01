import type { PhysicalWorld } from './world.ts'
import { sides, sub, xyz, type Side, type Vec } from './schema.ts'
import { skinDigit } from './hand.ts'
import { local } from './contact.ts'
import type { Command } from './skills.ts'
const round = (x: number) => Math.round(x * 1000) / 1000
const triple = (v: Vec) => v.map(round) as Vec
export type Touch = {
  segment: string
  at: Vec
  newtons: number
  kPa: number
  skinC?: number
  // Local tangential force on the skin (N) and motion over it (m/s).
  shear?: Vec
  slip?: Vec
  normal?: Vec
}

// MuJoCo expresses spatial velocity about the root subtree's centre of
// mass. Transport each body's velocity to the same material contact.
export function pointVelocity(w: PhysicalWorld, id: number, point: Vec): Vec {
  if (!id) return [0, 0, 0]
  const d = w.data
  const [x, y, z] = sub(point, xyz(d.subtree_com, w.model.body_rootid[id]))
  const [a, b, c] = xyz(d.cvel, 2 * id)
  const [u, v, t] = xyz(d.cvel, 2 * id + 1)
  return [u + b * z - c * y, v + c * x - a * z, t + a * y - b * x]
}
function tangential(vector: Vec, normal: Vec): Vec {
  const dot = vector[0] * normal[0] + vector[1] * normal[1] + vector[2] * normal[2]
  return [vector[0] - dot * normal[0], vector[1] - dot * normal[1], vector[2] - dot * normal[2]]
}

export function skin(w: PhysicalWorld, actor: number) {
  const r = w.rigs[actor],
    d = w.data
  const person = w.fixture.people[actor]
  const tactile =
    person.senseDelay !== undefined ||
    person.tighten ||
    person.anatomy === 'adult' ||
    person.fingers ||
    person.balance === 'delayed'
  const touch: Touch[] = []
  const prefix = 'p' + actor + '_'
  const bodies = w.model.geom_bodyid
  for (const c of w.contacts)
    for (const g of [c.a, c.b]) {
      const id = bodies[g],
        name = w.names[id]
      if (!name.startsWith(prefix)) continue
      const segment = name.slice(prefix.length)
      // Approximate patch load, not a finite-element pressure map. A 1 cm²
      // fingertip taxel and a 10 cm² sole/body taxel, scaled with stature.
      const area = (skinDigit.test(segment) ? 0.0001 : 0.001) * r.scale ** 2
      const point = local(w, id, sub(c.point, xyz(d.xpos, id)))
      const signal: Touch = {
        segment,
        at: triple(point),
        newtons: round(c.force),
        kPa: round(c.force / area / 1000),
      }
      const temperature = w.thermal?.degrees(id)
      if (temperature !== undefined) signal.skinC = Math.round(10 * temperature) / 10
      if (tactile) {
        const other = bodies[g === c.a ? c.b : c.a]
        const direction = g === c.b ? 1 : -1
        const relative = sub(pointVelocity(w, other, c.point), pointVelocity(w, id, c.point))
        signal.slip = triple(local(w, id, tangential(relative, c.normal)))
        const own = (v: Vec) => triple(local(w, id, v.map((x) => x * direction) as Vec))
        signal.shear = own(tangential(c.vector, c.normal))
        signal.normal = own(c.normal)
      }
      touch.push(signal)
    }
  return touch
}

// The reflex is allowed exactly the rounded samples available to the
// operator. It does not get the contacting body's identity, mass or motion.
export function slipping(readings: Touch[], side: Side) {
  let thumb = false,
    finger = false,
    slip = false
  for (const t of readings) {
    if (t.newtons <= 0.1 || !t.segment.endsWith('_' + side) || !skinDigit.test(t.segment)) continue
    if (t.segment.startsWith('Thumb')) thumb = true
    else finger = true
    if (t.slip && Math.hypot(...t.slip) > 0.015) slip = true
  }
  return thumb && finger && slip
}

type Response = { order: number; tick: number }
export type GripMemory = {
  queue: { tick: number; slipping: Side[] }[]
  held: Partial<Record<Side, Response>>
}
export function sampleGrip(w: PhysicalWorld, actor: number, memory: GripMemory) {
  const delay = w.fixture.people[actor].senseDelay ?? 1
  const signals = skin(w, actor)
  const { queue, held } = memory
  queue.push({ tick: w.tick, slipping: sides.filter((side) => slipping(signals, side)) })
  const active = w.active(actor)
  const reading = queue[0]?.tick + delay <= w.tick ? queue.shift() : undefined
  for (const side of sides) {
    const grip = active.findLast((c) => c.kind === 'grip' && c.side === side)
    if (
      !grip ||
      grip.kind !== 'grip' ||
      !grip.strength ||
      grip.strength >= 0.77 ||
      active.some((c) => c.kind === 'off' && c.system === 'motors')
    ) {
      delete held[side]
      continue
    }
    const order = w.commands.indexOf(grip)
    if (held[side]?.order === order) continue
    delete held[side]
    if (reading && reading.tick >= grip.at + (grip.fade ?? 0) && reading.slipping.includes(side))
      held[side] = { order, tick: w.tick }
  }
}

// Overlay a stronger target only while the originating request owns that
// hand. Explicit joint overrides still run last, including reduced caps.
export function tighten(w: PhysicalWorld, active: Command[], memory: GripMemory) {
  for (const side of sides) {
    const event = memory.held[side]
    if (!event) continue
    const grip = active.findLast((c) => c.kind === 'grip' && c.side === side)
    if (!grip || grip.kind !== 'grip' || grip !== w.commands[event.order]) continue
    active.push({ ...grip, source: 'slip correction', at: event.tick, strength: 0.77, fade: 4 })
  }
}

export function restoreGrip(w: PhysicalWorld, memories?: (GripMemory | null)[]) {
  const fail = (): never => {
    throw Error('Incompatible grip history')
  }
  const actors = w.fixture.people
  if (
    !Array.isArray(memories) ||
    memories.length !== actors.length ||
    !actors.some((a) => a.tighten)
  )
    return fail()
  return actors.map((person, i) => {
    const entry = memories[i]
    if (!person.tighten) return entry === null ? null : fail()
    const n = Math.min(w.tick, person.senseDelay ?? 1)
    if (
      !entry ||
      !Array.isArray(entry.queue) ||
      entry.queue.length !== n ||
      !entry.held ||
      !entry.queue.every(
        (f, k) =>
          f?.tick === w.tick - n + 1 + k &&
          Array.isArray(f.slipping) &&
          f.slipping.every((s) => sides.includes(s)),
      )
    )
      return fail()
    for (const side of sides) {
      const event = entry.held[side]
      if (event === undefined) continue
      const origin = w.commands[event?.order]
      if (
        !origin ||
        !Number.isSafeInteger(event.order) ||
        origin.actor !== i ||
        origin.kind !== 'grip' ||
        origin.side !== side ||
        !Number.isSafeInteger(event.tick) ||
        event.tick < origin.at ||
        event.tick > w.tick
      )
        return fail()
    }
    return structuredClone(entry)
  })
}
