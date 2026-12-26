import { Matrix4, Vector3, type PerspectiveCamera } from 'three'
import { nearby } from './nearby.ts'
import { silhouette, type Search } from './orient.ts'
import type { Encounters } from './encounters.ts'
import { Appearances, samples } from './appearance.ts'
import { SpeechMotion } from './speech-motion.ts'
import { gestureSamples } from './gesture.ts'
import { BriefMotion } from './brief-motion.ts'
import { facing } from './front.ts'
import { Glimpses } from './glimpse.ts'
import { field, Pursuit } from './pursuit.ts'
import { hz } from '../core/gait.ts'
import { predictMovement } from './prediction.ts'
import { spaceToStand } from './stance.ts'
import type { Point } from '../core/plan.ts'
import type { XYZ } from '../world/types.ts'
import type { Sight } from './evidence.ts'
import { depthAt, flow, type Surface } from './flow.ts'

type Change = NonNullable<ReturnType<typeof flow>> & Partial<ReturnType<typeof predictMovement>>
export type UV = [number, number]

// The only map from picture coordinates to metres stays on the simulator
// side. It records no object identity. A later lookup cannot follow a prop.
export class Projections {
  visibleClearance = false
  stance(actor: string, frame: number, p: Point, point: Point, gap: number) {
    const view = this.visibleClearance && this.records.get(actor)?.get(frame)
    return view ? spaceToStand(view, p, point, gap) : { gap }
  }
  private records = new Map<string, Map<number, Surface>>()
  nearby(actor: string, frame: number, tick: number) {
    const view = this.records.get(actor)?.get(frame)
    if (view?.tick === tick) return nearby(view)
  }
  private followers = new Map<string, Pursuit>()
  tracker(actor: string) {
    return this.followers.get(actor)
  }
  enableTracking(ids: string[]) {
    this.followers.clear()
    for (const id of ids) this.followers.set(id, new Pursuit())
  }
  private encounters = new Map<string, Encounters>()
  enableEncounters(observers: [string, Encounters][]) {
    this.encounters = new Map(observers)
  }
  private looks = new Map<string, Appearances>()
  enableAppearances(ids: string[]) {
    this.looks.clear()
    for (const id of ids) this.looks.set(id, new Appearances())
  }
  similarAppearance(actor: string, tick: number) {
    return this.looks.get(actor)?.earlier(tick) ?? []
  }
  private movement = new Map<string, SpeechMotion>()
  private dense = true
  enableSpeechMotion(ids: string[], dense = true) {
    this.dense = dense
    this.movement.clear()
    for (const id of ids) this.movement.set(id, new SpeechMotion())
  }
  orient(actor: string, frame: number, tick: number, sector: Search) {
    const surface = this.records.get(actor)?.get(frame)
    if (surface?.tick === tick) return silhouette(surface, sector, this.movement.get(actor))
  }
  briefMotion(actor: string, frame: number, tick: number, heading: number, detector: BriefMotion) {
    const view = this.records.get(actor)?.get(frame)
    if (view?.tick !== tick) return
    const light = this.movement.get(actor)?.light(view)
    if (light) return detector.observe(view, light, heading)
  }
  facing(actor: string, frame: number, tick: number, heading: number) {
    const view = this.records.get(actor)?.get(frame)
    if (view?.tick !== tick) return
    const light = this.movement.get(actor)?.light(view)
    if (light) return facing(view, light, heading)
  }
  gestures(actor: string, frame: number, tick: number, heading: number) {
    const view = this.records.get(actor)?.get(frame)
    if (view?.tick !== tick) return []
    const light = this.movement.get(actor)?.light(view)
    return light ? gestureSamples(view, light, heading, this.dense) : []
  }
  colors(actor: string, frame: number, pixels: Uint8Array) {
    const follower = this.tracker(actor)
    const movement = this.movement.get(actor)
    const looks = this.looks.get(actor)
    const memory = this.encounters.get(actor)
    if (!follower && !movement && !looks && !memory) return
    const surface = this.records.get(actor)?.get(frame)
    if (!surface) throw Error('Missing paired depth exposure')
    memory?.see(surface.tick, samples(surface, pixels))
    looks?.see(frame, surface, pixels)
    movement?.see(surface, pixels)
    follower?.see(field(frame, surface, pixels), this.leases.has(actor))
  }
  visualField(actor: string, frame: number, pixels: Uint8Array) {
    const surface = this.records.get(actor)?.get(frame)
    if (!surface) throw Error('Missing paired depth exposure')
    return field(frame, surface, pixels)
  }
  private leases = new Map<string, Set<number>>()

  glimpses(actor: string, motion = false, edges = false) {
    const detector = motion ? new BriefMotion() : undefined
    return new Glimpses(
      (view) => {
        const surface = this.records.get(actor)?.get(view.frame)
        return surface?.tick === view.tick &&
          surface.width === view.width &&
          surface.height === view.height
          ? surface
          : undefined
      },
      detector
        ? (view, heading) => this.briefMotion(actor, view.frame, view.tick, heading, detector)?.cue
        : undefined,
      edges,
    )
  }
  change(
    actor: string,
    a: Sight,
    b: Sight,
    ignoreWithin = 0,
    mixedDetail = false,
    predict = false,
  ): Change | null {
    const views = this.records.get(actor)
    const previous = views?.get(a.frame),
      current = views?.get(b.frame)
    if (!previous || !current || previous.tick !== a.tick || current.tick !== b.tick) return null
    const basic = flow(a, b, previous, current, ignoreWithin, mixedDetail, predict)
    if (!predict || !basic || !(a.moving || b.moving)) return basic
    return { ...basic, ...predictMovement(previous, current, ignoreWithin) }
  }

  // A request owns its exact visible surfaces until resolution. This does
  // not extend the lifetime of neighbouring frames or another actor's view.
  retain(actor: string, frames: number[]) {
    if (this.leases.has(actor)) throw Error('An image request is already pending')
    const records = this.records.get(actor)
    if (!records || !frames.length || frames.some((f) => !records.has(f)))
      throw Error('Missing private projection')
    const held = new Set(frames)
    this.leases.set(actor, held)
    return () => {
      if (this.leases.get(actor) !== held) return
      this.leases.delete(actor)
      const latest = Math.max(...[...records.values()].map((r) => r.tick))
      for (const frame of held)
        if (latest - records.get(frame)!.tick > 3 * hz) records.delete(frame)
    }
  }

  record(
    actor: string,
    frame: number,
    tick: number,
    camera: PerspectiveCamera,
    width: number,
    height: number,
    depth: Uint8Array,
    sample?: Surface['sample'],
  ) {
    const records = this.records.get(actor) ?? new Map<number, Surface>()
    for (const [key, v] of records)
      if (tick - v.tick > 3 * hz && !this.leases.get(actor)?.has(key)) records.delete(key)
    records.set(frame, {
      tick,
      width,
      height,
      near: camera.near,
      far: camera.far,
      depth,
      sample,
      inverse: new Matrix4().multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse),
    })
    this.records.set(actor, records)
  }
  // A point inferred near an outline must land on a visible surface
  // at a compatible depth. A foreground obstruction invalidates the aim.
  pixel(actor: string, frame: number, target: XYZ): UV | undefined {
    const view = this.records.get(actor)?.get(frame)
    if (!view) return
    const point = new Vector3(target.x, target.y, target.z).applyMatrix4(
      view.inverse.clone().invert(),
    )
    if (point.z < -1 || point.z > 1) return
    const uv: UV = [(1 + point.x) / 2, (1 - point.y) / 2]
    const seen = this.at(actor, frame, uv)
    if (seen && Math.hypot(seen.x - target.x, seen.y - target.y, seen.z - target.z) < 0.18)
      return uv
  }
  at(actor: string, frame: number, uv: UV): XYZ | null {
    const view = this.records.get(actor)?.get(frame)
    if (
      !view ||
      !Array.isArray(uv) ||
      uv.length !== 2 ||
      !uv.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    )
      return null
    const { width: w, height: h, inverse } = view
    const x = Math.min(w - 1, Math.floor(uv[0] * w)),
      y = h - 1 - Math.min(h - 1, Math.floor(uv[1] * h))
    const z = depthAt(view, x, y)
    if (z <= 0) return null
    const ray = this.visibleClearance ? view.sample : undefined
    const p = new Vector3(
      (2 * x + 2 * (ray?.x ?? 0.5)) / w - 1,
      (2 * y + 2 * (ray?.y ?? 0.5)) / h - 1,
      2 * z - 1,
    ).applyMatrix4(inverse)
    return { x: p.x, y: p.y, z: p.z }
  }
  clear() {
    this.visibleClearance = false
    this.leases.clear()
    this.followers.clear()
    this.records.clear()
    this.encounters.clear()
    this.looks.clear()
    this.movement.clear()
  }
}
