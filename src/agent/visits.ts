import { hz } from '../core/gait.ts'
import { distance, type Point } from '../core/plan.ts'
import type { Profile } from '../perception/run.ts'
import type { Event } from '../world/types.ts'
import type { Sensation } from '../world/effort.ts'

type Places = NonNullable<Profile['destinations']>
type Stop = { place: string; tick: number }
type Choice = { place: string; reason: 'rest' | 'preferred' | 'explore' | 'return' }
const near = 0.85

// The observer's familiar landmarks, own motion and sensed effort are
// sufficient. No map of walkable routes or current occupants is available.
export class Visits {
  private places: Places
  private favourite?: string
  private since?: Stop
  private stops = new Map<string, number>()
  private failed = new Map<string, number>()
  private seed: number
  private sought?: string
  private sampled = -Infinity

  constructor(profile: Pick<Profile, 'destinations' | 'favourite'>, seed = 109) {
    this.places = profile.destinations ?? {}
    this.favourite = profile.favourite
    this.seed = seed
  }

  sample(tick: number, p: Point, walking: boolean) {
    if (tick - this.sampled > 10) this.since = undefined
    this.sampled = tick
    if (walking) {
      this.since = undefined
      return
    }
    let closest = near,
      name
    for (const [place, mark] of Object.entries(this.places)) {
      const d = distance(p, mark)
      if (d < closest) {
        name = place
        closest = d
      }
    }
    if (name === undefined) this.since = undefined
    else if (this.since?.place !== name) this.since = { place: name, tick }
    else if (tick - this.since.tick >= 0.75 * hz) {
      this.stops.set(name, tick)
      this.failed.delete(name)
    }
  }

  // The last few actual pauses. Passing through, requesting a journey
  // and being diverted on the way do not amount to stopping there.
  recent(tick: number) {
    return Array.from(this.stops, ([place, tick]) => ({ place, tick }))
      .filter((s) => s.tick <= tick && tick - s.tick <= 180 * hz)
      .sort((a, b) => b.tick - a.tick)
      .slice(0, 3)
  }

  effect(e: Event) {
    if (e.kind === 'start') {
      this.sought = undefined
      if (e.command.action === 'walk') this.trying(e.command.to)
    } else if (e.kind === 'fail' && e.why === 'blocked path') this.blocked(e.tick)
    else if (e.kind === 'cancel' || e.kind === 'finish') this.sought = undefined
  }
  private trying(to: Point) {
    this.sought = Object.keys(this.places).find((name) => distance(this.places[name], to) < 0.04)
  }
  private blocked(tick: number) {
    if (this.sought) this.failed.set(this.sought, tick)
    this.sought = undefined
  }

  // Only for local routines. A reasoning model sees the stops it made
  // and an optional preference. It decides its next move for itself.
  choose(tick: number, p: Point, effort?: Sensation[]): Choice | undefined {
    const tired = effort?.includes('legs tiring') || effort?.includes('breathing hard')
    const exerted = tired || effort?.includes('legs working')
    if (
      this.since &&
      distance(p, this.places[this.since.place]) < near &&
      tick - this.sampled <= 10
    ) {
      const here = this.since.place
      const dwell =
        this.places[here].rest && exerted
          ? 10
          : here === this.favourite
            ? 5
            : this.since.tick > 0
              ? 1.9
              : 0
      if (tick - this.since.tick < dwell * hz) return
    }
    let best = -Infinity
    let chosen: Choice | undefined
    for (const [place, mark] of Object.entries(this.places)) {
      const d = distance(p, mark)
      // Avoid stopping in a doorway for leisure. It stays available to
      // an explicit walk, assigned routine or a resident who prefers it.
      if (mark.passage && place !== this.favourite) continue
      if (d < near || tick - (this.failed.get(place) ?? -Infinity) < 14 * hz) continue
      const elapsed = (tick - (this.stops.get(place) ?? -Infinity)) / hz
      // Novel destinations can be attractive. Interest in revisiting a
      // familiar place recovers over time. A long walk feels less appealing
      // when tired. A remembered resting place may now be occupied.
      const fresh = elapsed >= 180
      const novelty = fresh ? 1 : 0.84 * (1 - Math.exp(-elapsed / 44))
      const rest = mark.rest && exerted ? (tired ? 2.8 : 1.05) : 0
      const preference = place === this.favourite ? 1.24 * (1 - Math.exp(-elapsed / 28)) : 0
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
      const variation = 0.63 * (this.seed / 4294967296)
      const cost = Math.min(22, d) * (tired ? 0.065 : exerted ? 0.038 : 0.019)
      const score = novelty + rest + preference + variation - cost
      if (score > best) {
        best = score
        chosen = {
          place,
          reason: rest ? 'rest' : preference > 0 ? 'preferred' : fresh ? 'explore' : 'return',
        }
      }
    }
    return chosen
  }
}
