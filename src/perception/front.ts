import { angle, distance } from '../core/plan.ts'
import type { XYZ } from '../world/types.ts'
import type { Surface } from './flow.ts'
import { contours } from './orient.ts'
import { appearance, width } from './relief.ts'

// A pair of dark bands on either side of a raised bridge, approximately
// level and at similar depth. Use relative contrast within this image,
// without body poses, actor keys, a skin colour or an identity template.
// This is a rough head orientation cue. It cannot establish eye contact.
function frontal({ shade, depth }: NonNullable<ReturnType<typeof appearance>>) {
  const row = (v: Float32Array, i: number) => (v[i - 1] + v[i] + v[i + 1]) / 3
  const patch = (v: Float32Array, i: number) =>
    (row(v, i - width) + row(v, i) + row(v, i + width)) / 3
  function contrast(i: number, bridge: number) {
    const surround = (patch(shade, i + 4 * width) + patch(shade, i - 3 * width)) / 2
    return Math.min(bridge, surround) - row(shade, i)
  }
  // The contour may pass through the hair or lower face. Search along
  // the midline. Gaps in the optical grid propagate as NaN and fail.
  for (let y = 4; y < 30; y++)
    for (let x = 11; x <= 15; x++) {
      const i = x + y * width,
        bridge = patch(shade, i)
      const left = i - 5,
        right = i + 5
      if (!(contrast(left, bridge) >= 48 && contrast(right, bridge) >= 48)) continue
      const centre = patch(depth, i - 3 * width)
      const a = patch(depth, left - 3 * width),
        b = patch(depth, right - 3 * width)
      const rise = Math.min(a, b) - centre
      if (
        rise >= 0.001 &&
        rise <= 0.024 &&
        Math.abs(a - b) < 0.017 &&
        Math.abs(patch(depth, left) - patch(depth, right)) < 0.017
      )
        return true
    }
  return false
}

export type FacingCue = { tick: number; where: 'ahead' | 'ahead left' | 'ahead right' }
type Look = { tick: number; point: XYZ }
export function facing(view: Surface, light: Uint8Array, heading: number) {
  const marks = contours(view, { heading, side: 0, headroom: true })
  if (marks.length !== 1) return
  const [mark] = marks
  const direction = angle(mark.bearing - heading)
  if (Math.abs(direction) > 0.56) return
  const detail = appearance(view, light, mark)
  if (!detail || !frontal(detail)) return
  const where: FacingCue['where'] =
    Math.abs(direction) < 0.11 ? 'ahead' : direction > 0 ? 'ahead left' : 'ahead right'
  return { point: mark.point, where }
}

export class Facing {
  private prior?: Look
  private noticed?: FacingCue
  clear() {
    this.prior = undefined
    this.noticed = undefined
  }
  observe(tick: number, seen: ReturnType<typeof facing>) {
    const before = this.prior
    this.prior = seen ? { tick, point: seen.point } : undefined
    if (!seen || !before) return
    const dt = tick - before.tick
    const shift = distance(seen.point, before.point)
    if (
      dt < 8 ||
      dt > 22 ||
      shift > 0.1 + dt * 0.024 ||
      Math.abs(seen.point.y - before.point.y) > 0.16
    )
      return
    this.noticed = { tick, where: seen.where }
    return { point: seen.point, still: shift < 0.056 + dt * 0.002 }
  }
  recent(tick: number) {
    const cue = this.noticed
    if (cue && tick >= cue.tick && tick - cue.tick <= 90) return cue
  }
  takeCue(tick: number) {
    const cue = this.recent(tick)
    if (cue) this.noticed = undefined
    return cue
  }
}
