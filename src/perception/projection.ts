import { spaceToStand } from './stance.ts'
import type { Point } from '../core/plan.ts'
import { Matrix4, Vector3, type PerspectiveCamera } from 'three'
import { hz } from '../core/gait.ts'
import type { XYZ } from '../world/types.ts'
import type { Sight } from './evidence.ts'
import { depthAt, flow, type Surface } from './flow.ts'

export type UV = [number, number]

// The only map from picture coordinates to metres stays on the simulator
// side. It records no object identity. A later lookup cannot follow a prop.
export class Projections {
  stance(actor: string, frame: number, p: Point, point: Point, gap: number) {
    const view = this.records.get(actor)?.get(frame)
    return view ? spaceToStand(view, p, point, gap) : { gap }
  }
  private records = new Map<string, Map<number, Surface>>()
  private leases = new Map<string, Set<number>>()

  change(actor: string, a: Sight, b: Sight, ignoreWithin = 0) {
    const views = this.records.get(actor)
    const previous = views?.get(a.frame),
      current = views?.get(b.frame)
    if (!previous || !current || previous.tick !== a.tick || current.tick !== b.tick) return null
    return flow(a, b, previous, current, ignoreWithin)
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
      inverse: new Matrix4().multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse),
    })
    this.records.set(actor, records)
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
    const p = new Vector3((2 * x + 1) / w - 1, (2 * y + 1) / h - 1, 2 * z - 1).applyMatrix4(inverse)
    return { x: p.x, y: p.y, z: p.z }
  }
  clear() {
    this.leases.clear()
    this.records.clear()
  }
}
