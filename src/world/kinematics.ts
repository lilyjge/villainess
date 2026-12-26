// A prescribed surface gives the solver a velocity at contact. It can
// transfer momentum to a free body without being displaced by the solver.
import R from '@dimforge/rapier3d-compat'
import { travel } from '../core/motor.ts'
import type { Body, Event, Rotation, Touch } from './types.ts'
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

export class Surfaces {
  private moves: Movement[] = []
  private patches = new Map<number, Patch>()
  readonly previous?: Previous
  constructor(previous?: Previous) {
    this.previous = previous
  }

  add(w: R.World, shape: R.ColliderDesc, to: SurfacePose, from?: SurfacePose, patch?: Patch) {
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
    if (patch) shape.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
    const collider = w.createCollider(shape, body)
    if (patch) this.patches.set(collider.handle, patch)
  }

  advance(t: number) {
    for (const { body, from, to } of this.moves) {
      body.setNextKinematicTranslation(travel(from.at, to.at, t))
      body.setNextKinematicRotation(orientation(from.q, to.q, t))
    }
  }

  patch(handle: number) {
    return this.patches.get(handle)
  }

  // Combine the pressure across adjacent patches and substeps. No
  // projectile id, pose, witness list or inferred intention leaves here.
  feel(queue: R.EventQueue, dt: number, tick: number, events: Event[]) {
    const felt = new Map<Body, Map<Touch['site'], number>>()
    queue.drainContactForceEvents((e) => {
      const patch = this.patch(e.collider1()) ?? this.patch(e.collider2())
      if (!patch) return
      const { person, site } = patch
      const sensations = felt.get(person) ?? new Map()
      const impulse = e.totalForceMagnitude() * dt
      sensations.set(site, (sensations.get(site) ?? 0) + impulse)
      felt.set(person, sensations)
    })
    for (const [person, hits] of felt)
      for (const [site, value] of hits) {
        if (value > 0.015)
          events.push({ actor: person.id, tick, kind: 'touch', touch: pressure(site, value) })
      }
  }
}
