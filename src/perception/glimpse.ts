import { Vector4 } from 'three'
import { depthAt, type Surface } from './flow.ts'
import { hz } from '../core/gait.ts'
import { picture } from './attention.ts'
import type { Image, Sight } from './evidence.ts'
import type { ShortMovement } from './brief-motion.ts'

type Depth = (view: Sight) => Surface | undefined
type Motion = (view: Sight, heading: number) => ShortMovement | undefined

// Work only with the three measured surfaces. The live camera can shift
// during breathing and while articulating without a deliberate change
// of aim. Reject samples sliding by more than one screen pixel,
// and the near field swept by the wearer's own cuffs, grip and arms.
function stable(a: Surface, mid: Surface, b: Surface, indices: number[]) {
  const point = new Vector4()
  const transforms = [a, b].map((s) => s.inverse.clone().invert().multiply(mid.inverse))
  const tooNear = (s: Surface, x: number, y: number) => {
    const z = depthAt(s, x, y)
    return z < (s.far * (0.82 - s.near)) / (0.82 * (s.far - s.near))
  }
  const width = Math.ceil(mid.width / 8)
  return indices.filter((i) => {
    const x = Math.min(8 * (i % width) + 4, mid.width - 1)
    const y = Math.min(8 * Math.floor(i / width) + 4, mid.height - 1)
    for (const sample of [mid, a, b]) {
      for (const dx of [-3, 0, 3])
        for (const dy of [-3, 0, 3])
          if (
            tooNear(sample, Math.min(x + dx, sample.width - 1), Math.min(y + dy, sample.height - 1))
          )
            return false
    }
    const u = (2 * x + 1) / mid.width - 1,
      v = (2 * y + 1) / mid.height - 1
    const depth = 2 * depthAt(mid, x, y) - 1
    for (const matrix of transforms) {
      point.set(u, v, depth, 1).applyMatrix4(matrix)
      if (
        point.w <= 0 ||
        Math.hypot((point.x / point.w - u) * mid.width, (point.y / point.w - v) * mid.height) > 2
      )
        return false
    }
    return true
  })
}

// Compare a small excursion in brightness with *both* ends of a short,
// steady look. The endpoints must broadly agree at the same samples.
// This can catch a passing object as well as a fleeting movement.
// No actor, detector, label, world event or second camera is consulted.
function returned(a: Sight, mid: Sight, b: Sight, depth: Depth, edges: boolean) {
  const width = Math.ceil(a.width / 8)
  const height = Math.ceil(a.height / 8)
  const side = 6
  const changes: number[] = []
  const weak: number[] = []
  for (let i = 0; i < a.luma.length; i++) {
    const before = a.luma[i],
      peak = mid.luma[i],
      after = b.luma[i]
    const drift = Math.abs(before - after)
    const excursion = Math.min(Math.abs(before - peak), Math.abs(peak - after))
    if (drift > 14 || excursion < 28) {
      if (edges && excursion >= 16 && drift < excursion / 2) weak.push(i)
      continue
    }
    changes.push(i)
    // Reject a brief global change of light or camera motion.
    if (changes.length > a.luma.length * 0.12) return 0
  }
  // A compact edge can move and return across just a few coarse
  // samples. Require extra evidence of opposite-polarity returns right
  // beside the high-contrast ones. Uniform changes cannot qualify.
  const checkEdges = edges && weak.length >= 2 && weak.length < a.luma.length * 0.12
  if (changes.length < (checkEdges ? 3 : 4)) return 0
  const start = depth(a),
    peak = depth(mid),
    end = depth(b)
  if (!start || !peak || !end) return 0
  const eligible = stable(start, peak, end, changes)
  if (eligible.length < (checkEdges ? 3 : 4)) return 0
  // Maximum number of returns in a local patch. Overlapping windows
  // prevent a movement that straddles cell boundaries from disappearing.
  const votes = new Uint8Array(width * height)
  let best = 0
  for (const i of eligible) {
    const x = i % width,
      y = Math.floor(i / width)
    for (let j = Math.max(0, y - side + 1); j <= y; j++)
      for (let k = Math.max(0, x - side + 1); k <= x; k++)
        best = Math.max(best, ++votes[j * width + k])
  }
  if (best < 4 && best >= 3 && checkEdges) {
    const support = stable(start, peak, end, weak)
    for (const i of eligible) {
      const close = (j: number) =>
        Math.abs((j % width) - (i % width)) <= 2 &&
        Math.abs(Math.floor(j / width) - Math.floor(i / width)) <= 2
      const strong = eligible.filter(close)
      if (strong.length < 3) continue
      const lighter = (j: number) => mid.luma[j] > a.luma[j]
      if (!strong.some(lighter) || strong.every(lighter)) continue
      if (support.filter(close).length >= 2) return 4
    }
  }
  return best
}

// One optional earlier picture, consumed by the next regular request.
// It cannot wake the scheduler, extend a depth lease or increase its quota.
export class Glimpses {
  private recent: Sight[] = []
  private depth: Depth
  private motion?: Motion
  private noticed?: ShortMovement
  private edges: boolean
  constructor(depth: Depth, motion?: Motion, edges = false) {
    this.edges = edges
    this.depth = depth
    this.motion = motion
  }
  takeMotion(tick: number) {
    const cue = this.noticed
    this.noticed = undefined
    return cue && tick >= cue.tick && tick - cue.tick <= 6 * hz ? cue : undefined
  }
  private candidate?: { image: Image; weight: number }
  observe(view: Sight, busy = false, heading = 0) {
    const last = this.recent.at(-1)
    if (
      view.moving ||
      busy ||
      view.luma.length !== Math.ceil(view.width / 8) * Math.ceil(view.height / 8)
    ) {
      this.recent = []
      return
    }
    if (
      last &&
      (view.width !== last.width ||
        view.height !== last.height ||
        view.tick <= last.tick ||
        view.tick - last.tick > hz / 4)
    )
      this.recent = []
    if (this.candidate && view.tick - this.candidate.image.tick > hz * 6) this.candidate = undefined
    this.recent.push(view)
    while (this.recent.length > 7 || this.recent[0].tick < view.tick - hz) this.recent.shift()
    // A coherent reversal can be subtle enough to lose the coarse
    // brightness vote. If its peak is still in view memory, allow the
    // original picture to compete for the one earlier slot.
    const seen = this.motion?.(view, heading)
    if (seen) {
      this.noticed = seen
      const peak = this.recent.find((p) => p.tick === seen.peak)
      if (peak && (this.candidate?.weight ?? 0) < 7)
        this.candidate = { image: picture(peak), weight: 7 }
    }
    const count = this.recent.length
    // Keep one representative midpoint. Prefer a distinct local return.
    for (let i = 0; i + 2 < count; i++) {
      const middle = this.recent[Math.floor((i + count - 1) / 2)]
      const weight = returned(this.recent[i], middle, view, this.depth, this.edges)
      if (weight >= 4 && weight > (this.candidate?.weight ?? 0))
        this.candidate = { image: picture(middle), weight }
    }
  }
  take(tick: number) {
    const saved = this.candidate?.image
    this.candidate = undefined
    this.recent = this.recent.slice(-1)
    return saved && tick - saved.tick <= 6 * hz && saved.tick < tick ? saved : undefined
  }
}
