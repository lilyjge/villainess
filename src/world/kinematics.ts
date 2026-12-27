// A prescribed surface gives the solver a velocity at contact. It can
// transfer momentum to a free body without being displaced by the solver.
import R from '@dimforge/rapier3d-compat'
import { travel } from '../core/motor.ts'
import type { Body, Event, Item, Rotation, Touch } from './types.ts'
import type { Previous, SurfacePose } from './surfaces.ts'

type Movement = { body: R.RigidBody; from: SurfacePose; to: SurfacePose }
type Patch = { person: Body; site: Touch['site'] }

function orientation(a: Rotation, b: Rotation, t: number) {
  // Choose the short quaternion arc between adjacent ticks.
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1
  const mix = (x: number, y: number) => x * (1 - t) + sign * y * t
  const x = mix(a.x, b.x),
    y = mix(a.y, b.y),
    z = mix(a.z, b.z),
    w = mix(a.w, b.w)
  const d = Math.hypot(x, y, z, w)
  return { x: x / d, y: y / d, z: z / d, w: w / d }
}

export function pressure(site: Touch['site'], impulse: number): Touch {
  return { site, direction: 'against', strength: Math.min(1, Math.sqrt(impulse / 0.65)) }
}

// Short impact threshold in N·s. At 720 Hz gravity alone changes a
// free velocity by about 0.014 m/s. Ignore the small resting reaction.
export const disturbance = (load: Item) => Math.max(0.0001, 0.025 * load.kg)

export function advanceSurface({ body, from, to }: Movement, t: number) {
  body.setNextKinematicTranslation(travel(from.at, to.at, t))
  body.setNextKinematicRotation(orientation(from.q, to.q, t))
}

export class Surfaces {
  private moves: Movement[] = []
  private patches = new Map<number, Patch>()
  private loads = new Map<number, Item>()
  private grips = new Set<number>()
  readonly previous?: Previous
  constructor(previous?: Previous) {
    this.previous = previous
  }

  add(
    w: R.World,
    shape: R.ColliderDesc,
    to: SurfacePose,
    from?: SurfacePose,
    patch?: Patch,
    item?: Item,
  ) {
    const { at, q } = to
    let body: R.RigidBody | undefined
    if (
      from &&
      (at.x !== from.at.x ||
        at.y !== from.at.y ||
        at.z !== from.at.z ||
        q.x !== from.q.x ||
        q.y !== from.q.y ||
        q.z !== from.q.z ||
        q.w !== from.q.w)
    ) {
      const a = from.at
      body = w.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(a.x, a.y, a.z).setRotation(from.q),
      )
      this.moves.push({ body, from, to })
    } else shape.setTranslation(at.x, at.y, at.z).setRotation(q)
    if (patch || item) shape.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
    const collider = w.createCollider(shape, body)
    if (patch) this.patches.set(collider.handle, patch)
    if (item && patch) this.grips.add(collider.handle)
    else if (item) this.loads.set(collider.handle, item)
  }

  advance(t: number) {
    for (const movement of this.moves) advanceSurface(movement, t)
  }

  load(handle: number) {
    return this.loads.get(handle)
  }

  patch(handle: number) {
    return this.patches.get(handle)
  }

  // Combine the pressure across adjacent patches and substeps. No
  // projectile id, pose, witness list or inferred intention leaves here.
  feel(queue: R.EventQueue, dt: number, tick: number, events: Event[]) {
    const felt = new Map<Body, Map<Touch['site'], number>>()
    let disturbed: Item | undefined
    queue.drainContactForceEvents((e) => {
      if (disturbed) return
      const a = e.collider1(),
        b = e.collider2()
      const impulse = e.totalForceMagnitude() * dt
      const load = this.load(a) ?? this.load(b)
      // Ignore solver noise and steady contact. Release just the first
      // affected pile. Later contacts may change once it has finite mass.
      if (load && impulse > disturbance(load)) {
        disturbed = load
        return
      }
      const patch = this.patch(a) ?? this.patch(b)
      if (!patch) return
      if ((this.grips.has(a) || this.grips.has(b)) && impulse < 0.005) return
      const { person, site } = patch
      const sensations = felt.get(person) ?? new Map()
      sensations.set(site, (sensations.get(site) ?? 0) + impulse)
      felt.set(person, sensations)
    })
    if (disturbed) return disturbed
    for (const [person, hits] of felt)
      for (const [site, value] of hits) {
        if (value > 0.015)
          events.push({ actor: person.id, tick, kind: 'touch', touch: pressure(site, value) })
      }
  }
}
