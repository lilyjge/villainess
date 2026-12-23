import { Matrix4, Vector3, type PerspectiveCamera } from 'three'
import { hz } from '../core/gait.ts'
import type { XYZ } from '../world/types.ts'

export type UV = [number, number]
type Surface = { tick: number; width: number; height: number; depth: Uint8Array; inverse: Matrix4 }

// The only map from picture coordinates to metres stays on the simulator
// side. It records no object identity. A later lookup cannot follow a prop.
export class Projections {
  private records = new Map<string, Map<number, Surface>>()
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
    for (const [key, v] of records) if (tick - v.tick > 3 * hz) records.delete(key)
    records.set(frame, {
      tick,
      width,
      height,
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
    const { width: w, height: h, depth, inverse } = view
    const x = Math.min(w - 1, Math.floor(uv[0] * w)),
      y = h - 1 - Math.min(h - 1, Math.floor(uv[1] * h))
    const i = (y * w + x) * 4
    // Inverse of Three's packDepthToRGBA, sampled at the centre of this pixel.
    const z = (depth[i] + (depth[i + 1] + (depth[i + 2] + depth[i + 3] / 255) / 256) / 256) / 256
    if (z <= 0) return null
    const p = new Vector3((2 * x + 1) / w - 1, (2 * y + 1) / h - 1, 2 * z - 1).applyMatrix4(inverse)
    return { x: p.x, y: p.y, z: p.z }
  }
  clear() {
    this.records.clear()
  }
}
