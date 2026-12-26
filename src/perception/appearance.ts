import { hz } from '../core/gait.ts'
import { Vector4 } from 'three'
import { contours, distance } from './orient.ts'
import type { Surface } from './flow.ts'

// Coarse colour proportions from patches below an upright contour, measured
// in the RGB picture. Reject pixels at a discontinuous depth, never read
// through an obstacle or infer what garment or person produced the colour.
export type Colour = [number, number, number]
const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
export function samples(view: Surface, pixels: Uint8Array) {
  if (pixels.length !== view.width * view.height * 4) throw Error('Wrong appearance exposure')
  const looks = []
  const project = view.inverse.clone().invert()
  const projected = new Vector4()
  for (const patch of contours(view)) {
    const c = patch.point
    const r: number[] = [],
      g: number[] = [],
      b: number[] = []
    const dx = Math.cos(patch.bearing),
      dz = -Math.sin(patch.bearing)
    for (const y of [0.235, 0.27, 0.31, 0.35, 0.39, 0.43, 0.47, 0.51]) {
      for (const side of [
        -0.145, -0.115, -0.085, -0.055, -0.025, 0.025, 0.055, 0.085, 0.115, 0.145,
      ]) {
        projected.set(c.x + side * dx, c.y - y, c.z + side * dz, 1).applyMatrix4(project)
        const x = Math.floor(((1 + projected.x / projected.w) * view.width) / 2)
        const row = Math.floor(((1 + projected.y / projected.w) * view.height) / 2)
        if (x < 0 || row < 0 || x >= view.width || row >= view.height || !(projected.w > 0))
          continue
        if (Math.abs(distance(view, x, row) - projected.w) > 0.18) continue
        const k = (x + row * view.width) * 4
        const sum = pixels[k] + pixels[k + 1] + pixels[k + 2]
        if (sum < 60 || sum > 700) continue
        r.push((255 * pixels[k]) / sum)
        g.push((255 * pixels[k + 1]) / sum)
        b.push((255 * pixels[k + 2]) / sum)
      }
    }
    if (r.length < 22) continue
    const tint: Colour = [Math.round(median(r)), Math.round(median(g)), Math.round(median(b))]
    looks.push({ point: c, tint })
  }
  return looks
}

export const difference = (a: Colour, b: Colour) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))

type Exposure = { frame: number; tick: number; colours: Colour[] }

// Keep a private, short, ordered history of colour alone. No location,
// trajectory, object key, direction, extracted facial template or names.
// Matching does not establish continuity through the intervening views.
const threshold = 8
const step = 10
const overlap = (a: Colour, b: Colour) => difference(a, b) <= threshold
export class Appearances {
  private history: Exposure[] = []
  private last: { tick: number; tint: Colour }[] = []

  see(frame: number, view: Surface, pixels: Uint8Array) {
    this.add(
      frame,
      view.tick,
      samples(view, pixels).map((patch) => patch.tint),
    )
  }
  add(frame: number, tick: number, colours: Colour[]) {
    const latest = this.history.at(-1)
    if (latest && (latest.frame >= frame || latest.tick >= tick))
      throw Error('Out-of-order appearance exposure')
    this.history.push({ frame, tick, colours })
    while (tick - this.history[0].tick > 180 * hz) this.history.shift()
    this.last = this.last.filter((s) => tick - s.tick <= 12 * hz)
  }
  earlier(now: number) {
    const current = this.history.at(-1)
    if (!current || current.tick !== now || now < 13 * hz) return []
    for (const tint of current.colours) {
      if (this.last.some((s) => overlap(tint, s.tint))) continue
      const matches = this.history.map(({ colours }) => colours.filter((c) => overlap(c, tint)))
      const i = matches.length - 1
      // Abstain on similar simultaneous contours, including at return.
      if (matches[i].length !== 1 || !this.confirmed(matches, i)) continue
      let away = 0
      let before = -1
      for (let k = i - 1; k >= 0; k--) {
        const tick = this.history[k].tick
        if (this.history[k + 1].tick - tick > step || now - tick > 8 * hz) break
        if (!matches[k].length) {
          if (!away) away = tick
          if (now - away > 5 * hz) break
          if (away - tick + step >= 3 * hz) {
            before = k
            break
          }
        } else away = 0
      }
      if (before < 0) continue
      const past: { frame: number; tick: number }[] = []
      for (let k = before - 1; k >= 0; k--) {
        const { frame, tick } = this.history[k]
        if (now - tick < 13 * hz || matches[k].length !== 1 || !this.confirmed(matches, k)) continue
        if (past.some((q) => q.tick - tick < hz)) continue
        past.push({ frame, tick })
        if (past.length === 6) break
      }
      if (past.length) {
        this.last.push({ tick: now, tint })
        return past
      }
    }
    return []
  }
  private confirmed(matches: Colour[][], i: number) {
    for (let j = i - 1; j >= 0 && this.history[i].tick - this.history[j].tick <= hz / 2; j--) {
      if (this.history[j + 1].tick - this.history[j].tick > step || matches[j].length > 1) break
      if (matches[j].length === 1) return true
    }
    return false
  }
}
