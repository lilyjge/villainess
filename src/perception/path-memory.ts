import { angle, distance, type Point } from '../core/plan.ts'
import { hz, type Body, type Command } from '../world/types.ts'

// Only this person's movement between their own exposures. The current
// sample is the anchor. Earlier entries contain no global coordinates.
type Observer = Pick<Body, 'x' | 'z' | 'yaw' | 'gaze'>
type Step = { left: number; forward: number; turn: number }
type Sample = Step & { frame: number; tick: number; pitch: number; look: number }

const span = 3 * 60 * hz
const quantize = (n: number, unit: number) => Math.round(n / unit) * unit
function step(a: Pick<Observer, 'x' | 'z' | 'yaw'>, b: Observer): Step {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const s = Math.sin(a.yaw),
    c = Math.cos(a.yaw)
  return {
    left: quantize(dx * c - dz * s, 0.005),
    forward: quantize(dx * s + dz * c, 0.005),
    turn: quantize(angle(b.yaw - a.yaw), 0.015),
  }
}
function undo(p: Point & { yaw: number }, d: Step) {
  p.yaw = angle(p.yaw - d.turn)
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw)
  p.x -= d.left * c + d.forward * s
  p.z -= d.forward * c - d.left * s
}

// Thin the traced polyline, including reversals. No route lookup or
// visibility query. A corner that was cut too tight can physically fail.
function bends(path: Point[]) {
  const last = path.length - 1
  const keep = new Set([last])
  const stack = [[0, last]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    const a = path[start],
      b = path[end]
    const dx = b.x - a.x,
      dz = b.z - a.z
    let best = 0.045,
      corner = start
    for (let i = start + 1; i < end; i++) {
      const x = path[i].x - a.x,
        z = path[i].z - a.z
      const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)))
      const error = Math.hypot(x - dx * t, z - dz * t)
      if (error > best) {
        best = error
        corner = i
      }
    }
    if (corner !== start) {
      keep.add(corner)
      stack.push([start, corner], [corner, end])
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => path[i])
}

export class PathMemory {
  private last?: Point & { yaw: number }
  private records: Sample[] = []

  record(frame: number, tick: number, p: Observer) {
    const previous = this.records.at(-1)
    if (previous && (tick <= previous.tick || frame <= previous.frame))
      throw Error('Out of order private exposure')
    const delta = step(this.last ?? p, p)
    this.records.push({
      ...delta,
      tick,
      frame,
      pitch: quantize(p.gaze.pitch, 0.025),
      look: quantize(p.gaze.yaw, 0.025),
    })
    while (this.records[0].tick < tick - span) this.records.shift()
    this.last = { x: p.x, z: p.z, yaw: p.yaw }
  }

  // The reply can arrive between exposures, even while we walk.
  retrace(frame: number, now: number, p: Observer): Command | null {
    if (!this.last || !Number.isSafeInteger(frame) || frame < 1) return null
    const current = this.records.at(-1)!
    if (current.tick > now || now - current.tick > hz) return null
    const cursor = { x: p.x, z: p.z, yaw: p.yaw }
    const route: Point[] = [{ x: p.x, z: p.z }]
    let length = 0
    undo(cursor, step(this.last, p))
    for (let i = this.records.length - 1; i >= 0; i--) {
      const seen = this.records[i]
      if (seen.frame < frame || now - seen.tick > span) return null
      const travelled = distance(route.at(-1)!, cursor)
      length += travelled
      if (length > 24) return null
      if (travelled > 0.0001) route.push({ x: cursor.x, z: cursor.z })
      if (seen.frame === frame) {
        const points = bends(route)
        return {
          action: 'walk',
          to: points.at(-1)!,
          trail: points.slice(0, -1),
          facing: angle(cursor.yaw + seen.look),
          pitch: seen.pitch,
        }
      }
      undo(cursor, seen)
    }
    return null
  }
}
