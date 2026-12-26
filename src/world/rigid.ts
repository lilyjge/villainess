// Fixed-step rigid bodies. Each tick starts from the positions, velocities
// and rotations in State. No unrecorded solver cache survives a seek.
import { scaleOf } from '../core/body.ts'
import R from '@dimforge/rapier3d-compat'
import { hall } from '../core/plan.ts'
import { top } from './geometry.ts'
import { guided, itemPose, skin, supportSoles, type Previous } from './surfaces.ts'
import { disturbance, Surfaces } from './kinematics.ts'
import { center, extent, rotate, upright } from './orientation.ts'
import { loadedPiece, loosen, releaseUnstable, settle } from './stability.ts'
import { solids } from './solids.ts'
import {
  hz,
  type Event,
  type Emit,
  type Body,
  type Item,
  type Momentum,
  type Rotation,
  type State,
  type XYZ,
} from './types.ts'

await R.init()

const zero = (): XYZ => ({ x: 0, y: 0, z: 0 })
const xyz = ({ x, y, z }: XYZ): XYZ => ({ x, y, z })
const speed = (v: XYZ) => Math.hypot(v.x, v.y, v.z)
const finite = (q: XYZ) => !!q && [q.x, q.y, q.z].every(Number.isFinite)
const sleepTicks = 20
export const asleep = (m: Momentum) => m.quiet === sleepTicks
export const moving = (s: State) => s.items.some((i) => i.momentum && !asleep(i.momentum))

export function validRigid(s: State, i: Item) {
  const q = i.rotation,
    m = i.momentum
  if (
    i.rollingFriction !== undefined &&
    (!Number.isFinite(i.rollingFriction) || i.rollingFriction < 0)
  )
    return false
  if (
    i.restitution !== undefined &&
    !(Number.isFinite(i.restitution) && i.restitution >= 0 && i.restitution <= 1)
  )
    return false
  if (i.supportVelocity !== undefined) {
    const l = i.location
    if (
      !s.loadDynamics ||
      !i.bearingKg ||
      !('owner' in l) ||
      l.loadOffset ||
      !finite(i.supportVelocity) ||
      speed(i.supportVelocity) > 3.241 ||
      !s.items.some(
        ({ location: r }) =>
          'owner' in r && r.owner === l.owner && r.hand === l.hand && r.loadOffset,
      )
    )
      return false
  }
  if (q === undefined && m === undefined) return true
  if (!s.dynamics) return false
  if (
    q !== undefined &&
    (!finite(q) || !Number.isFinite(q.w) || Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) > 1e-5)
  )
    return false
  if (m === undefined) return true
  if (
    !m ||
    !('at' in i.location) ||
    !finite(m.velocity) ||
    !finite(m.angular) ||
    !Number.isSafeInteger(m.quiet) ||
    m.quiet < 0 ||
    m.quiet > sleepTicks ||
    (asleep(m) && (speed(m.velocity) > 0 || speed(m.angular) > 0)) ||
    (m.sounded !== undefined &&
      (!Number.isSafeInteger(m.sounded) || m.sounded < 0 || m.sounded > s.tick))
  )
    return false
  const p = i.location.at
  const f = s.floor ?? s.courtBounds ?? hall.bounds
  return (
    finite(p) &&
    p.y >= -0.01 &&
    p.y < 1000 &&
    p.x >= f.left - 0.01 &&
    p.x <= f.right + 0.01 &&
    p.z >= f.far - 0.01 &&
    p.z <= f.near + 0.01 &&
    speed(m.velocity) < 250 &&
    speed(m.angular) < 1e5
  )
}

// Momentum enters in N s. Off-centre impulses act about the centre of
// mass in the principal axes of a solid box or vertical cylinder.
export function impulse(item: Item, j: XYZ, where?: XYZ) {
  const l = item.location
  if (!('at' in l) || !finite(j) || (where !== undefined && !finite(where))) return false
  const mass = item.kg
  const m = item.momentum ?? { velocity: zero(), angular: zero(), quiet: 0 }
  const c = center(item, l.at)
  const p = where ?? c,
    arm = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z }
  const dw = spin(item, arm, j)
  const v = m.velocity,
    a = m.angular
  const velocity = { x: v.x + j.x / mass, y: v.y + j.y / mass, z: v.z + j.z / mass }
  const angular = { x: a.x + dw.x, y: a.y + dw.y, z: a.z + dw.z }
  if (!finite(velocity) || !finite(angular) || speed(velocity) > 100 || speed(angular) > 1e4)
    return false
  item.momentum = { ...m, velocity, angular, quiet: 0 }
  return true
}

function spin(item: Item, arm: XYZ, j: XYZ) {
  const q = item.rotation ?? upright,
    mass = item.kg
  const torque = rotate(
    q,
    { x: arm.y * j.z - arm.z * j.y, y: arm.z * j.x - arm.x * j.z, z: arm.x * j.y - arm.y * j.x },
    true,
  )
  const w = item.width ** 2,
    h = item.height ** 2,
    d = item.depth ** 2,
    r = w / 4
  const cylinder = item.shape === 'cylinder'
  return rotate(q, {
    x: (12 * torque.x) / (mass * (h + (cylinder ? 3 * r : d))),
    y: (12 * torque.y) / (mass * (cylinder ? 6 * r : w + d)),
    z: (12 * torque.z) / (mass * (h + (cylinder ? 3 * r : w))),
  })
}

const dot = (a: XYZ, b: XYZ) => a.x * b.x + a.y * b.y + a.z * b.z
const times = (a: XYZ, k: number) => ({ x: a.x * k, y: a.y * k, z: a.z * k })
const minus = (a: XYZ, b: XYZ) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const cross = (a: XYZ, b: XYZ) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})

// A short driven contact transfers momentum along the surface normal.
// The effective inverse mass includes the lever arm at the point of
// impact. Glancing blows spend some of the motion turning the object.
export function collide(item: Item, point: XYZ, normal: XYZ, velocity: XYZ, kg: number) {
  if (
    !('at' in item.location) ||
    !finite(point) ||
    !finite(normal) ||
    !finite(velocity) ||
    !Number.isFinite(kg) ||
    kg <= 0 ||
    speed(normal) < 1e-7
  )
    return 0
  const n = times(normal, 1 / speed(normal))
  const arm = minus(point, center(item, item.location.at))
  const m = item.momentum
  const relative = minus(minus(velocity, m?.velocity ?? zero()), cross(m?.angular ?? zero(), arm))
  const closing = dot(relative, n)
  if (closing <= 0) return 0
  const inverse = 1 / kg + 1 / item.kg + dot(cross(spin(item, arm, n), arm), n)
  const magnitude = (closing * (1 + (item.restitution ?? 0.16))) / inverse
  return impulse(item, times(n, magnitude), point) ? magnitude : 0
}

// Sweep a pad over the distance it travelled this tick, against the
// same measured geometry and bodies used for flight. No destination id.
export function sweepContact(
  s: State,
  actor: Body,
  from: XYZ,
  to: XYZ,
  radius: number,
  kg: number,
  emit: Emit,
) {
  const w = new R.World(zero())
  try {
    const surfaces = room(s, w, actor)
    const loose = insert(s, w, surfaces)
    w.updateSceneQueries()
    const delta = minus(to, from)
    const hit = w.castShape(from, upright, delta, new R.Ball(radius), 1, false)
    if (!hit) return
    // For a world cast Rapier reports the struck collider first. Its
    // witness and outward normal are already in world coordinates.
    const point = xyz(hit.witness1),
      n = times(hit.normal1, -1)
    const item = loose.find((part) => part.collider.handle === hit.collider.handle)?.i
    const velocity = times(delta, hz)
    const piece = surfaces.load(hit.collider.handle)
    const load = piece && loadedPiece(s, piece)
    if (piece && load) {
      const { x, y, z } = load.pieces.get(piece)!
      // Compute the impulse on a provisional body before committing.
      // A separating pad or a brush below the solver tolerance has no effect.
      const sample: Item = {
        ...piece,
        location: { at: { x, y, z } },
        momentum: { velocity: load.root.supportVelocity ?? zero(), angular: zero(), quiet: 0 },
      }
      const magnitude = collide(sample, point, n, velocity, kg)
      if (magnitude > disturbance(piece)) {
        loosen(load, emit)
        piece.momentum = sample.momentum
        return { time: hit.toi, point, item: piece, magnitude }
      }
      return { time: hit.toi, point, magnitude }
    }
    const magnitude = item
      ? collide(item, point, n, velocity, kg)
      : kg * Math.max(0, dot(velocity, n))
    return { time: hit.toi, point, item, magnitude, patch: surfaces.patch(hit.collider.handle) }
  } finally {
    w.free()
  }
}

function shape(i: Item) {
  const { width: w, height: h, depth: d } = i
  return (
    i.shape === 'cylinder'
      ? R.ColliderDesc.cylinder(h / 2, w / 2)
      : R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
  )
    .setMass(i.kg)
    .setFriction(i.friction ?? 0.45)
    .setFrictionCombineRule(R.CoefficientCombineRule.Min)
    .setRestitution(i.restitution ?? 0.16)
    .setRestitutionCombineRule(R.CoefficientCombineRule.Max)
}

function room(s: State, w: R.World, except?: Body, previous?: Previous) {
  const surfaces = new Surfaces(previous)
  solids(s, (b, q, driver) => {
    const box = R.ColliderDesc.cuboid(b.width / 2, b.height / 2, b.depth / 2).setFriction(1)
    const at = { x: b.x, y: b.y + b.height / 2, z: b.z }
    surfaces.add(w, box, { at, q: q ?? upright }, driver && previous?.get(driver)?.[0])
  })
  for (const p of s.people) {
    if (p === except) continue
    if (s.momentum) {
      const start = previous?.get(p)
      skin(p, s.tick).forEach((pose, j) => {
        const { length, radius, site } = pose
        const shape = length
          ? R.ColliderDesc.capsule(length / 2, radius)
          : R.ColliderDesc.ball(radius)
        surfaces.add(w, shape, pose, start?.[j], { person: p, site })
      })
    } else {
      const size = scaleOf(p)
      const height = (p.support ? 1.24 : 1.7 - 0.72 * (p.bend ?? 0)) * size
      w.createCollider(
        R.ColliderDesc.capsule(height / 2 - 0.16 * size, 0.16 * size).setTranslation(
          p.x,
          height / 2,
          p.z,
        ),
      )
    }
  }
  return surfaces
}

type Free = {
  i: Item
  b: R.RigidBody
  collider: R.Collider
  start: XYZ
  peak: number
  hit?: XYZ
  supported: boolean
}
function insert(s: State, w: R.World, surfaces = new Surfaces()) {
  const free: Free[] = []
  for (const i of s.items) {
    const pose = itemPose(s, i)
    if (!pose) continue
    const { at: start, q } = pose
    if (guided(s, i)) {
      const l = i.location
      const held = s.loadDynamics === 'impacts' && 'owner' in l
      const carrier = held && !l.loadOffset ? s.people.find((p) => p.id === l.owner) : undefined
      surfaces.add(
        w,
        shape(i),
        pose,
        surfaces.previous?.get(i)?.[0],
        carrier && held
          ? { person: carrier, site: l.hand === 'left' ? 'left hand' : 'right hand' }
          : undefined,
        held ? i : undefined,
      )
      continue
    }
    const m = i.momentum
    const v = m?.velocity ?? zero()
    const b = w.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y, start.z)
        .setRotation(q)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(m?.angular ?? zero())
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setAngularDamping(0.22),
    )
    free.push({ i, b, collider: w.createCollider(shape(i), b), start, peak: 0, supported: false })
  }
  return free
}

// An asleep flag must not suspend an object in midair after a restore.
// The loose support can be another rotated body or the rim of a case.
export function validRest(s: State) {
  if (!s.items.some((i) => i.momentum && asleep(i.momentum))) return true
  const w = new R.World({ x: 0, y: -9.81, z: 0 })
  try {
    room(s, w)
    const free = insert(s, w)
    const shapes: R.Collider[] = []
    w.forEachCollider((c) => shapes.push(c))
    return free.every(({ i, collider }) => {
      if (!i.momentum || !asleep(i.momentum)) return true
      let supported = false
      for (const other of shapes) {
        if (other.handle === collider.handle) continue
        const hit = collider.contactCollider(other, 0.002)
        if (!hit) continue
        if (hit.distance < -0.008) return false
        if (hit.normal1.y < -0.18) supported = true
      }
      return supported
    })
  } finally {
    w.free()
  }
}

function contacts(w: R.World, body: Free, prior: XYZ) {
  // Net contact impulse over this substep, excluding gravity. CCD
  // sometimes completes the bounce before the final manifold is queried.
  const v = body.b.linvel()
  const impulse =
    body.i.kg * Math.hypot(v.x - prior.x, v.y - prior.y + 9.81 * w.timestep, v.z - prior.z)
  const strongest = impulse > body.peak
  if (strongest) {
    body.peak = impulse
    body.hit = xyz(body.b.translation())
  }
  let score = -1
  const near: R.Collider[] = []
  w.contactPairsWith(body.collider, (other) => near.push(other))
  for (const other of near) {
    w.contactPair(body.collider, other, (manifold, flipped) => {
      const count = manifold.numSolverContacts()
      if (!count) return
      if ((flipped ? 1 : -1) * manifold.normal().y > 0.25) {
        for (let j = 0; j < manifold.numContacts(); j++)
          if (manifold.contactDist(j) <= 0.0006) body.supported = true
      }
      if (!strongest) return
      // A sliding object can touch both floor and wall. Locate the blow
      // on the manifold whose normal best explains the momentum change.
      const n = manifold.normal()
      const along = Math.abs(
        n.x * (v.x - prior.x) + n.y * (v.y - prior.y + 9.81 * w.timestep) + n.z * (v.z - prior.z),
      )
      if (along <= score) return
      score = along
      const mid = zero()
      for (let j = 0; j < count; j++) {
        const at = manifold.solverContactPoint(j)
        mid.x += at.x / count
        mid.y += at.y / count
        mid.z += at.z / count
      }
      body.hit = mid
    })
  }
}

function integrate(s: State, events: Event[], body: Free) {
  const { i, b, start, peak, hit, supported } = body
  const p = b.translation(),
    v = xyz(b.linvel()),
    a = xyz(b.angvel())
  // Approximate rolling resistance at a supported contact. Coulomb
  // friction alone need not dissipate energy in a rolling cylinder.
  if (supported && i.shape === 'cylinder' && Math.abs(v.y) < 0.04) {
    const rolling = speed(a) * i.width * 0.5
    const planar = Math.hypot(v.x, v.z)
    if (Math.abs(rolling - planar) < 0.04) {
      const f = Math.max(
        0,
        1 - ((i.rollingFriction ?? 0.02) * 9.81) / (hz * Math.max(0.0001, rolling, planar)),
      )
      v.x *= f
      v.z *= f
      a.x *= f
      a.y *= f
      a.z *= f
    }
  }
  const displacement = Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z)
  const old = i.momentum
  const slow = speed(v) < 0.022 && speed(a) < 0.17
  // Leave undisturbed placements and their existing support relationships
  // exact. An impact can set any free neighbour in motion.
  if ((!old || asleep(old)) && slow && displacement < 0.00045 && supported) return
  const q = b.rotation()
  const norm = Math.hypot(q.x, q.y, q.z, q.w)
  const rotation: Rotation = { x: q.x / norm, y: q.y / norm, z: q.z / norm, w: q.w / norm }
  i.rotation = rotation
  const quiet = slow && supported ? Math.min(sleepTicks, (old?.quiet ?? 0) + 1) : 0
  const m: Momentum = { velocity: v, angular: a, quiet }
  if (old?.sounded !== undefined) m.sounded = old.sounded
  if (asleep(m)) {
    m.angular = zero()
    m.velocity = zero()
  }
  i.momentum = m
  let y = p.y - extent(i).height / 2
  if (asleep(m)) {
    // Restore the analytic contact plane after the small compression
    // allowed by the solver. A controlled slide can start here later.
    if (Math.abs(y) < 0.0004) y = 0
    for (const t of s.tables) {
      if (
        Math.abs(top(t) - y) < 0.0004 &&
        Math.abs(t.x - p.x) <= t.width / 2 &&
        Math.abs(t.z - p.z) <= t.depth / 2
      )
        y = top(t)
    }
  }
  i.location = { at: { x: p.x, y, z: p.z } }
  if (hit && peak > Math.max(0.001, i.kg * 0.17) && s.tick - (m.sounded ?? -100) > 4) {
    m.sounded = s.tick
    // One shared impact can accelerate both bodies. Keep the individual
    // ledger entries and let the pair produce one local sound.
    // A pad and a support can compress the same rigid object within
    // one tick. Keep the two contact records and one audible transient.
    const pad =
      s.momentum &&
      events.findLast((e) => e.kind === 'impact' && e.actor && e.item === i.id && e.tick === s.tick)
    const nearby = events.findLast(
      (e) =>
        e.tick === s.tick &&
        e.kind === 'noise' &&
        e.sound === 'knock' &&
        e.level !== undefined &&
        ((pad && e.actor === pad.actor) ||
          Math.hypot(e.at.x - hit.x, e.at.y - hit.y, e.at.z - hit.z) < 0.08),
    )
    events.push({ kind: 'impact', actor: '', tick: s.tick, item: i.id, at: hit, impulse: peak })
    const level = Math.min(77, Math.max(22, 53 + 14 * Math.log10(peak / 0.23)))
    if (nearby?.kind === 'noise') nearby.level = Math.max(level, nearby.level ?? 0)
    else events.push({ kind: 'noise', actor: '', tick: s.tick, sound: 'knock', at: hit, level })
  }
}

export function advanceRigid(
  s: State,
  events: Event[],
  changed: boolean,
  start?: { poses: Previous; nearby: boolean },
) {
  const velocities =
    s.loadDynamics === 'impacts' && start
      ? new Map(
          s.items.flatMap((i) => (i.supportVelocity ? [[i, i.supportVelocity] as const] : [])),
        )
      : undefined
  if (s.loadDynamics) releaseUnstable(s, events, start?.poses)
  if (s.momentum) supportSoles(s, events, !!start?.nearby)
  if (
    !start?.nearby &&
    !moving(s) &&
    !s.items.some((i) => {
      if (!i.momentum || !('at' in i.location)) return false
      const at = i.location.at
      // A moving person or carried support can disturb a settled object.
      return (
        changed ||
        s.people.some(
          (p) =>
            (p.motion || p.turn || p.bend || p.steady) &&
            Math.hypot(at.x - p.x, at.z - p.z) < 0.82 + Math.hypot(i.width, i.depth, i.height) / 2,
        )
      )
    })
  )
    return
  // Solve tentatively with every statically supported piece. On a
  // forceful contact, discard that pass and resolve the same tick with
  // the affected pieces free. Every repeat removes at least one link.
  for (;;) {
    const struck = solve(s, events, start?.poses)
    if (!struck) return
    const load = loadedPiece(s, struck)
    if (!load) throw Error('Missing carried support')
    loosen(
      load,
      (p, e) => events.push({ actor: p.id, tick: s.tick, ...e }),
      start?.poses,
      velocities,
    )
  }
}

function solve(s: State, events: Event[], previous?: Previous) {
  const w = new R.World({ x: 0, y: -9.81, z: 0 })
  const queue = s.momentum ? new R.EventQueue(false) : undefined
  try {
    const steps = s.momentum ? 12 : 3
    w.timestep = 1 / (hz * steps)
    const settings = w.integrationParameters
    settings.allowedLinearError = 0.00004
    // With small-steps PGS the event queue reports only the last
    // internal substep. Expose all twelve to collect real contact
    // forces, and keep the speculative margin small enough to avoid
    // slowing an object noticeably before impact. Preserve older tapes.
    const fastest = Math.max(
      0,
      ...s.items.map((i) => (i.momentum ? speed(i.momentum.velocity) : 0)),
    )
    settings.predictionDistance = s.momentum
      ? 0.0002
      : Math.max(0.008, Math.min(0.08, 1.15 * fastest * w.timestep))
    settings.numSolverIterations = s.momentum ? 1 : 4
    settings.numInternalPgsIterations = s.momentum ? 8 : 2
    settings.maxCcdSubsteps = 3
    const surfaces = room(s, w, undefined, previous)
    const free = insert(s, w, surfaces)
    for (let k = 0; k < steps; k++) {
      surfaces.advance((k + 1) / steps)
      const prior = free.map((part) => part.b.linvel())
      w.step(queue)
      free.forEach((part, i) => contacts(w, part, prior[i]))
    }
    const struck = queue && surfaces.feel(queue, w.timestep, s.tick, events)
    if (struck) return struck
    for (const part of free) integrate(s, events, part)
    if (s.loadDynamics)
      for (const { i } of free) if (i.momentum && asleep(i.momentum)) settle(s, events, i)
  } finally {
    queue?.free()
    w.free()
  }
}
