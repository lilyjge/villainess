import { Looming } from '../perception/looming.ts'
import type { Field } from '../perception/nearby.ts'
import { recoil } from '../world/brace.ts'
import type { Body } from '../world/types.ts'

// A fast reaction can happen before the next decision. It spends no
// model turn and never assigns a cause or an intention to the movement.
export class Protection {
  private motion = new Looming()
  private offset: number
  constructor(seed: number) {
    this.offset = Math.abs(seed) % 10
  }
  due(tick: number) {
    return tick % 10 === this.offset
  }
  clear() {
    this.motion.clear()
  }
  observe(p: Body, sample: Field | undefined) {
    if (!sample) return false
    const cue = this.motion.observe(sample)
    return cue ? recoil(p, 0.52 + cue.closing * 0.097, cue.location) : false
  }
}
