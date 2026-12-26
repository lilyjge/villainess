import { hz } from '../core/gait.ts'
import { distance, type Point } from '../core/plan.ts'
import type { Profile, SocialPreference } from '../perception/run.ts'
import type { Sound } from '../perception/evidence.ts'
import type { Event } from '../world/types.ts'
import type { Sensation } from '../world/effort.ts'

type Places = NonNullable<Profile['destinations']>
type Stop = { place: string; tick: number }
type Heard = { tick: number; speaker?: string }
export type RecentStop = Stop & { heardSpeech?: Heard }
type Choice = {
  place: string
  reason: 'rest' | 'preferred' | 'explore' | 'return' | 'stay' | 'resume' | SocialPreference
}
type Plan = { ticks: number; left: number; interval: number; due: number }
const near = 0.85

// The observer's familiar landmarks, own motion and sensed effort are
// sufficient. No map of walkable routes or current occupants is available.
export class Visits {
  private places: Places
  private favourite?: string
  private since?: Stop
  private company?: SocialPreference
  private speech = new Map<string, Heard>()
  private stops = new Map<string, number>()
  private failed = new Map<string, number>()
  private seed: number
  private sought?: string
  private sampled = -Infinity
  private plans = new Map<string, Plan>()

  constructor(
    profile: Pick<Profile, 'destinations' | 'favourite' | 'stays' | 'socialPreference'>,
    seed = 109,
  ) {
    this.places = profile.destinations ?? {}
    this.favourite = profile.favourite
    this.company = profile.socialPreference
    for (const stay of profile.stays ?? []) {
      const ticks = stay.seconds * hz
      this.plans.set(stay.place, {
        ticks,
        left: ticks,
        interval: (stay.againAfter ?? Infinity) * hz,
        due: 0,
      })
    }
    this.seed = seed
  }

  sample(tick: number, p: Point, walking: boolean) {
    if (tick - this.sampled > 10) this.since = undefined
    const elapsed = tick - this.sampled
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
      // A return with several seconds of quiet weakens the old association.
      // It does not establish that the room is empty.
      const sound = this.speech.get(name)
      if (sound && sound.tick < this.since.tick && tick - this.since.tick >= 5 * hz)
        this.speech.delete(name)
      this.failed.delete(name)
      // Count actual stationary samples. A detour, a walk through the area,
      // or time spent elsewhere cannot finish a pending visit.
      const plan = this.plans.get(name)
      if (plan && plan.due <= tick && elapsed > 0) {
        plan.left -= Math.min(elapsed, tick - plan.due)
        if (plan.left <= 0) {
          plan.left = plan.ticks
          plan.due = tick + plan.interval
        }
      }
    }
  }

  staying(tick: number, p: Point) {
    if (!this.since || tick < this.sampled || tick - this.sampled > 10) return
    const { place } = this.since
    const plan = this.plans.get(place)
    if (plan && plan.due <= tick && distance(p, this.places[place]) < near)
      return { place, ticks: plan.left }
  }

  // Bind a sound only to the listener's own established stop. No
  // speaker position, message, intention or other person's history.
  hear(sound: Sound, p: Point, walking: boolean) {
    const { tick } = sound,
      stop = this.since
    if (
      !stop ||
      walking ||
      sound.sound !== 'voice' ||
      !sound.words ||
      sound.masked ||
      sound.strength === 'faint' ||
      tick < this.sampled ||
      tick - this.sampled > 10 ||
      tick - stop.tick < hz ||
      distance(p, this.places[stop.place]) >= near
    )
      return
    const prior = this.speech.get(stop.place)
    // Do not assign an identity when two different voices arrive together.
    const speaker =
      prior?.tick === tick && prior.speaker !== sound.speaker ? undefined : sound.speaker
    this.stops.set(stop.place, tick)
    this.speech.set(stop.place, speaker ? { tick, speaker } : { tick })
  }

  private sound(place: string, tick: number) {
    const speech = this.speech.get(place)
    if (speech && speech.tick <= tick && tick - speech.tick <= 120 * hz) return speech
  }

  private attraction(place: string, tick: number, elapsed: number) {
    const heard = this.sound(place, tick)
    if (!this.company || !heard) return 0
    const age = (tick - heard.tick) / hz
    const weight = Math.exp(-age / 62)
    if (this.company === 'quiet') return -1.72 * weight
    // Let a little time pass after leaving before the attraction grows.
    return (heard.speaker ? 2.55 : 2.1) * weight * (1 - Math.exp(-elapsed / 8))
  }

  // The last few actual pauses. Passing through, requesting a journey
  // and being diverted on the way do not amount to stopping there.
  recent(tick: number): RecentStop[] {
    return Array.from(this.stops, ([place, tick]) => ({ place, tick }))
      .filter((s) => s.tick <= tick && tick - s.tick <= 180 * hz)
      .sort((a, b) => b.tick - a.tick)
      .slice(0, 3)
      .map((stop) => {
        const sound = this.sound(stop.place, tick)
        return sound ? { ...stop, heardSpeech: { ...sound } } : stop
      })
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
    if (this.staying(tick, p)) return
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
    let best = -Infinity,
      otherwise = -Infinity
    let chosen: Choice | undefined, neutral: string | undefined
    for (const [place, mark] of Object.entries(this.places)) {
      const d = distance(p, mark)
      // Avoid stopping in a doorway for leisure. It stays available to
      // an explicit walk, assigned routine or a resident who prefers it.
      const plan = this.plans.get(place)
      const visit = plan && plan.due <= tick ? plan : undefined
      if (mark.passage && place !== this.favourite && !visit) continue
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
      // Fresh plans compete with fatigue and nearby opportunities.
      // A partially completed stay is easier to return to just after
      // leaving. Remember the outstanding work beyond that short boost.
      const resume = visit && visit.left < visit.ticks
      const purpose = visit ? 2.1 + (resume ? 1.35 * Math.exp(-elapsed / 40) : 0) : 0
      const ordinary = novelty + rest + preference + variation + purpose - cost
      const score = ordinary + this.attraction(place, tick, elapsed)
      if (ordinary > otherwise) {
        otherwise = ordinary
        neutral = place
      }
      if (score > best) {
        best = score
        let reason: Choice['reason'] = fresh ? 'explore' : 'return'
        if (visit) reason = resume ? 'resume' : 'stay'
        else if (rest) reason = 'rest'
        else if (preference > 0) reason = 'preferred'
        chosen = { place, reason }
      }
    }
    if (
      chosen &&
      this.company &&
      chosen.place !== neutral &&
      (chosen.reason === 'return' || chosen.reason === 'explore' || chosen.reason === 'preferred')
    )
      chosen.reason = this.company
    return chosen
  }
}
