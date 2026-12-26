import { strained } from '../world/effort.ts'
import { hz } from '../world/types.ts'
import { picture, type Sample, type Selection, type Trigger } from './attention.ts'
import type { Cue, Self, Sight } from './evidence.ts'
import type { Projections } from './projection.ts'

type Compare = (a: Sight, b: Sight, ignoreWithin: number) => ReturnType<Projections['change']>
const manual = [
  'reach',
  'place',
  'offer',
  'accept',
  'open',
  'close',
  'slide',
  'write',
  'switch',
  'release',
  'strike',
]

// This selector keeps observing during an outstanding call. A local selection
// is only a candidate for attention. The separate scheduler decides whether to
// spend a request, combine it with other evidence or keep it for later.
export class Watch {
  readonly counts = {
    updates: 0,
    pendingUpdates: 0,
    observations: 0,
    views: 0,
    pendingViews: 0,
    selections: 0,
    periodic: 0,
    motion: 0,
    rawChanges: 0,
    changes: 0,
    reveals: 0,
  }
  private compare: Compare
  private self: Self
  private lastView?: Sight
  private lastSelection: number
  private lastMotion = -Infinity
  private lastReveal = -Infinity
  private lastCold = 0
  private exertionAlert = false
  private lastSounds = new Map<string, number>()
  private lastTouches = new Map<string, number>()
  private cues: Cue[] = []
  private flags = new Set<Trigger>()
  private inspect = false
  private watchStart: boolean
  private movingArms = false

  constructor(self: Self, opening: Sight, compare: Compare, watchStart = false) {
    this.self = self
    this.exertionAlert = strained(self.exertion)
    this.lastView = opening
    this.lastSelection = opening.tick
    this.compare = compare
    this.watchStart = watchStart
  }

  update(sample: Sample): Selection | null {
    const { counts, flags } = this
    counts.updates++
    counts.observations += sample.observations.length
    if (sample.pending) counts.pendingUpdates++
    this.inspect ||= !!sample.inspect
    const busy = sample.focus === 'busy'
    let current: Sight | undefined
    for (const e of sample.observations) {
      if (e.sense === 'sight') {
        current = e
        counts.views++
        if (sample.pending) counts.pendingViews++
      } else if (e.sense === 'body') {
        if (
          // The tick between parts of a sequence is not a completed task.
          (e.activity === 'idle' && !e.step && (this.self.activity !== 'idle' || this.self.step)) ||
          (this.watchStart && manual.includes(e.activity) && e.activity !== this.self.activity) ||
          (e.paused && !this.self.paused)
        )
          flags.add('progress')
        // Let sustained strain compete for attention once. Recover well
        // below the threshold before waking on another episode.
        if (strained(e.exertion)) {
          if (!this.exertionAlert) flags.add('effort')
          this.exertionAlert = true
        } else if (!e.exertion?.some((x) => x.endsWith('working'))) this.exertionAlert = false
        this.self = e
      } else if (e.sense === 'hearing') {
        const key = e.sound + e.bearing
        const onset = e.tick - (this.lastSounds.get(key) ?? -Infinity) > hz
        this.lastSounds.set(key, e.tick)
        if (e.words) {
          this.cues.push(e)
          flags.add('voice')
        } else if (onset) {
          this.cues.push(e)
          if (e.strength === 'loud' || (!busy && e.sound !== 'step')) flags.add('sound')
        }
      } else if (e.sense === 'touch') {
        const changed = Math.abs((this.lastTouches.get(e.site) ?? -1) - e.strength) > 0.15
        this.lastTouches.set(e.site, e.strength)
        if (changed) {
          this.cues.push(e)
          if (e.strength >= (busy ? 0.75 : 0.6)) flags.add('touch')
        }
      } else if (e.strength >= (busy ? 0.8 : 0.5) && e.strength > this.lastCold + 0.2) {
        this.cues.push(e)
        this.lastCold = e.strength
        flags.add('cold')
      }
    }
    if (!current) return null
    const now = current.tick
    const arms =
      manual.includes(this.self.activity) || ['bow', 'point'].includes(this.self.activity)
    // A sleeve and the desk it uncovers are both near the eye. Discount
    // that range during a gesture, while still watching the far side of the room.
    const working = arms || this.movingArms
    const flow = this.lastView && this.compare(this.lastView, current, working ? 1.1 : 0)
    if (flow) {
      if (current.moving) counts.motion++
      if (flow.raw >= 0.01) counts.rawChanges++
      const steady = !current.moving && !this.lastView?.moving
      const threshold = busy ? 0.015 : sample.focus === 'watching' && steady ? 0.003 : 0.0045
      const reveal =
        flow.lost !== undefined
          ? flow.lost >= threshold
          : flow.revealed >= 0.015 || (!working && flow.edge > 0.15)
      // Separate the onset of motion from what it subsequently uncovers.
      // Avoid waking on the return stroke of a gesture or our own arms.
      if (reveal && now - this.lastReveal >= hz) {
        this.lastMotion = this.lastReveal = now
        flags.add('reveal')
        counts.reveals++
      } else if ((flow.unexpected ?? flow.cluster) >= threshold && now - this.lastMotion >= hz) {
        this.lastMotion = now
        flags.add('change')
        counts.changes++
      }
    }
    this.lastView = current
    this.movingArms = arms
    if (this.inspect) flags.add('inspection')
    if (now - this.lastSelection >= 2 * hz) flags.add('periodic')
    if (!flags.size) return null
    this.lastSelection = now
    this.inspect = false
    counts.selections++
    if (flags.has('periodic')) counts.periodic++
    const result: Selection = {
      tick: now,
      self: this.self,
      triggers: [...flags],
      images: [picture(current)],
      sensations: this.cues,
    }
    this.cues = []
    flags.clear()
    return result
  }
}
