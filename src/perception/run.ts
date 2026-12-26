import type { PathMemory } from './path-memory.ts'
import type { World } from '../world/world.ts'
import type { Event, State, XYZ } from '../world/types.ts'
import { hz } from '../core/gait.ts'
import { Sensors, type Familiar, type Vision } from './sensors.ts'
import { Attention, type Focus, type Sample, type Selection } from './attention.ts'
import type { Context, Cue, Sight } from './evidence.ts'
import { encode } from './adapter.ts'

export type SocialPreference = 'company' | 'quiet'
export type Stay = { place: string; seconds: number; againAfter?: number }
export type Profile = {
  // Optional local routine data. Kept out of channel.context and model requests.
  stays?: Stay[]
  socialPreference?: SocialPreference
  context: Context
  favourite?: string
  callWords?: string[]
  destinations?: Readonly<
    Record<
      string,
      { x: number; z: number; yaw?: number; pitch?: number; rest?: XYZ; passage?: boolean }
    >
  >
  familiar?: Familiar
  focus?: Focus
  // A fixed offset within the sampling period can spread GPU work. Never
  // derive an actor's schedule from the presence or actions of other people.
  visualPhase?: number
}
export type Witness = { seat: number; selected: Selection; personal: Context }
export type Moment = { state: State; witnesses: Witness[] }
export type Archive = {
  moments: Moment[]
  effects: Event[]
  signals: { seat: number; observed: Cue }[]
}

class Channel {
  // Eligibility is local to the witness and independent of how many PNGs
  // the spectator retains. Depth and pending requests bound actual use.
  readonly supplied = new Set<number>()
  readonly destinations?: Profile['destinations']
  path?: PathMemory
  sensors: Sensors
  attention: Pick<Attention, 'update'> = new Attention()
  context: Context
  focus?: Focus
  inspect = false
  pending = false
  stream: Sample[] = []
  latest?: Witness
  sight?: Sight

  constructor(vision: Vision, interval: number, profile?: Profile) {
    this.destinations = profile?.destinations
    this.sensors = new Sensors(vision, profile?.familiar, interval, profile?.visualPhase)
    this.context = structuredClone(profile?.context ?? { goal: '', places: [], memories: [] })
    this.focus = profile?.focus
  }
}

// Drive the same clock with or without a spectator. Keep the expensive raw
// stream only when recording an experiment. The normal archive stores selected
// images and their contemporary wider scenes, separate from the input adapter.
export class Run {
  readonly world: World
  readonly moments: Moment[] = []
  readonly signals: Archive['signals'] = []
  readonly counts = { draws: 0, decisions: 0, images: 0, calls: 0, retries: 0 }
  private cursor: number
  private channels = new Map<string, Channel>()
  private snapshots = new Map<number, State>()
  private recordRaw: boolean
  private observed = -1
  private onSample?: (seat: number, sample: Sample) => void
  constructor(
    world: World,
    vision: Vision,
    options: {
      profiles?: Map<string, Profile>
      interval?: number
      recordRaw?: boolean
      onSample?: (seat: number, sample: Sample) => void
    } = {},
  ) {
    this.world = world
    this.onSample = options.onSample
    this.recordRaw = options.recordRaw ?? false
    this.cursor = world.events.length
    for (const p of world.state.people)
      this.channels.set(
        p.id,
        new Channel(vision, options.interval ?? 10, options.profiles?.get(p.id)),
      )
  }
  channel(id: string) {
    const c = this.channels.get(id)
    if (!c) throw new Error('Unknown observer')
    return c
  }
  input(id: string) {
    const w = this.channel(id).latest
    return w ? encode(w.selected, w.personal) : null
  }
  capture() {
    const s = this.world.state
    if (this.observed === s.tick) return
    if (this.observed >= 0 && s.tick !== this.observed + 1)
      throw new Error('Skipped a sensory update')
    const events = this.world.events.slice(this.cursor)
    this.cursor = this.world.events.length
    const witnesses: Witness[] = []
    let sampled = false
    for (const [seat, p] of s.people.entries()) {
      const c = this.channel(p.id)
      const observations = c.sensors.sample(s, p, events)
      for (const observed of observations)
        if (observed.sense !== 'sight' && observed.sense !== 'body')
          this.signals.push({ seat, observed })
      const sight = observations.find((o) => o.sense === 'sight')
      if (sight) {
        c.sight = sight
        this.counts.draws++
        sampled = true
      }
      if (!observations.length && !c.inspect) continue
      const sample: Sample = {
        observations,
        focus: c.focus,
        pending: c.pending,
        inspect: c.inspect,
      }
      this.onSample?.(seat, sample)
      if (this.recordRaw) c.stream.push(sample)
      const selected = c.attention.update(sample)
      c.inspect = false
      if (!selected) continue
      for (const image of selected.images) c.supplied.add(image.frame)
      c.latest = { seat, selected, personal: structuredClone(c.context) }
      witnesses.push(c.latest)
      this.counts.images += selected.images.length
      this.counts.decisions++
    }
    if (sampled) {
      this.snapshots.set(s.tick, structuredClone(s))
      for (const tick of this.snapshots.keys())
        if (tick < s.tick - 3 * hz) this.snapshots.delete(tick)
    }
    if (witnesses.length) {
      for (const w of witnesses) {
        const earlier = w.selected.images[0].tick
        if (earlier !== s.tick && !this.moments.some((m) => m.state.tick === earlier))
          this.moments.push({ state: this.snapshots.get(earlier)!, witnesses: [] })
      }
      this.moments.push({ state: this.snapshots.get(s.tick)!, witnesses })
    }
    this.observed = s.tick
  }
  step() {
    this.capture()
    this.world.step()
    this.capture()
  }
  advance(ticks: number) {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new Error('Expected a count of ticks')
    this.capture()
    for (let i = 0; i < ticks; i++) this.step()
  }
  archive(): Archive {
    return structuredClone({
      moments: [...this.moments].sort((a, b) => a.state.tick - b.state.tick),
      effects: this.world.events,
      signals: this.signals,
    })
  }
}
