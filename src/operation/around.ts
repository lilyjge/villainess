import type { Personal } from '../physical/senses.ts'
import type { Patch } from './vision.ts'
import type { Side } from '../physical/schema.ts'
import { take, put, withdraw, type Order, type Mode } from './reach.ts'

// Authored right-side detour for a person a few metres from a counter.
// Estimate distance and bearing from sight again at each stop.
export function detour(mode: Mode, revised: boolean, steady = false) {
  let retried = false
  let phase = 0
  let hand: Side | undefined
  return (person: Personal, mark: Patch | null) => {
    const plan: Order[] = []
    let delay = 0
    const move = (forward: number, left: number, turn: number, duration: number) => {
      plan.push({ after: delay, input: { kind: 'step', forward, left, turn, duration } })
      delay += duration + 55
    }
    const look = (pitch: number, yaw = 0, at = delay) => {
      plan.push({ after: at, input: { kind: 'gaze', pitch, yaw, fade: 35, duration: 36000 } })
    }
    const done = (action: string, wait = delay) => {
      phase++
      return { action, plan, mark, wait }
    }
    if (hand) {
      const pads =
        person.body?.touch.filter((t) => t.segment.endsWith('_' + hand) && t.newtons > 0.1) ?? []
      if (
        !pads.some((t) => t.segment.startsWith('Thumb')) ||
        !pads.some((t) => /^(Index|Middle|Ring|Little)/.test(t.segment))
      ) {
        if (steady && !retried && person.body) {
          plan.push(...withdraw(mode, hand))
          hand = undefined
          retried = true
          return done('withdraw', 129)
        }
        return done('miss', 0)
      }
      plan.push(...put(mode, person, hand))
      return done(plan.length ? 'place' : 'lost', 268)
    }
    if (!mark || !person.body) return done('lost', 0)
    const [x, , z] = mark.estimate
    const distance = Math.hypot(x, z)
    if (phase === 0 && distance > 1.5) {
      move(0, 0, mark.bearing, 30 * (1 + Math.ceil(Math.abs(mark.bearing) / 0.22)))
      // Leave room between the arm and the edge. Plant both feet before
      // switching from a sideways gait to walking forward.
      move(0, -0.555, 0, 193)
      move(0, -0.55, 0, 193)
      // Shorter walks put both soles down more often along the aisle.
      if (steady) for (let i = 0; i < 4; i++) move(1.025, 0, 0, 268)
      else for (let i = 0; i < 3; i++) move(1.38, 0, 0, 335)
      move(0, 0, 1.6, 278)
      return done('around')
    }
    if (phase === 1 && distance > 0.63) {
      move(1.14, 0, 0, 287)
      move(0, 0, 1.6, 278)
      look(0.68, 0, delay - 55)
      return done('approach')
    }
    const side = x >= 0 ? 'L' : 'R'
    if (revised && phase < 4 && distance > 0.47) {
      move(Math.min(0.27, distance - 0.426), 0, 0, 90)
      return done('closer')
    }
    hand = side
    // Bias slightly past the visible face for a three-dimensional load.
    const inside = steady ? ([0.04 * x, -0.005, 0.01] as [number, number, number]) : undefined
    plan.push(...take(mode, mark, side, inside))
    return done('grasp', 268)
  }
}
