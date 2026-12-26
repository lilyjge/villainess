import { Vector4, type Matrix4 } from 'three'
import { depthAt, type Surface } from './flow.ts'
import type { XYZ } from '../world/types.ts'

type Picture = { view: Surface; project: Matrix4; light: Uint8Array }
type Candidate = { point: XYZ; score: number; bearing: number }

// One observer's short optical memory. The cue is a local contrast change
// during an already heard sound. No lip labels or reference to another body.
export class SpeechMotion {
  private history: Picture[] = []
  see(view: Surface, pixels: Uint8Array) {
    const light = new Uint8Array(view.width * view.height)
    if (pixels.length !== 4 * light.length) throw Error('Mismatched speech view')
    for (let i = 0, j = 0; i < light.length; i++, j += 4)
      light[i] = (pixels[j] + 2 * pixels[j + 1] + pixels[j + 2]) >> 2
    this.history.push({ view, project: view.inverse.clone().invert(), light })
    while (this.history.length > 10 || view.tick - this.history[0].view.tick > 90)
      this.history.shift()
  }

  light(view: Surface) {
    const latest = this.history.at(-1)
    return latest?.view === view ? latest.light : undefined
  }

  choose(heard: number, candidates: Candidate[]) {
    // By the time a glance begins, a silent listener may have turned too.
    // Only examine samples through the first exposure after the heard unit.
    const prior = this.history.filter(
      ({ view }) => view.tick >= heard - 32 && view.tick <= heard + 10,
    )
    if (prior.length < 2 || candidates.length < 2) return candidates[0]?.point
    const scores = candidates.map((candidate) => ({
      point: candidate.point,
      score: candidate.score - Math.min(0.18, 0.012 * change(candidate, prior)),
    }))
    scores.sort((a, b) => a.score - b.score)
    return scores[0].point
  }
}

function change({ point, bearing }: Candidate, prior: Picture[]) {
  const dx = Math.cos(bearing),
    dz = -Math.sin(bearing)
  const v = new Vector4()
  function sample({ view, project, light }: Picture, x: number, y: number) {
    v.set(point.x + dx * x, point.y + y, point.z + dz * x, 1).applyMatrix4(project)
    const u = ((1 + v.x / v.w) * view.width) / 2 - 0.5,
      t = ((1 + v.y / v.w) * view.height) / 2 - 0.5
    if (v.w <= 0 || u < 0 || t < 0 || u >= view.width - 1 || t >= view.height - 1) return NaN
    const depth = depthAt(view, Math.round(u), Math.round(t))
    const distance = (view.near * view.far) / (view.far - depth * (view.far - view.near))
    if (Math.abs(distance - v.w) > 0.095) return NaN
    const w = view.width,
      i = Math.floor(u) + Math.floor(t) * w,
      a = u % 1,
      b = t % 1
    return (
      (1 - b) * ((1 - a) * light[i] + a * light[i + 1]) +
      b * ((1 - a) * light[i + w] + a * light[i + w + 1])
    )
  }
  // Sample rows below the aim. A narrow change has more weight than
  // displacing the entire patch. Missing or occluded samples abstain.
  const contrast = []
  for (let j = 1; j <= 13; j++) {
    let row = 0
    for (let i = -2; i <= 2; i++) {
      const values = prior.map((pic) => sample(pic, i * 0.012, -0.008 * j))
      row += Math.max(...values) - Math.min(...values)
    }
    if (Number.isFinite(row)) contrast.push(row / 5)
  }
  if (contrast.length < 7) return 0
  contrast.sort((a, b) => a - b)
  const background = contrast[contrast.length >> 1]
  if (background > 16) return 0
  return Math.max(0, contrast.at(-1)! - 1.2 * background - 3)
}
