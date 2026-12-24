import type { Run } from '../perception/run.ts'
import { encode } from '../perception/adapter.ts'
import { Watch } from '../perception/watch.ts'
import type { Focus, Selection, Trigger } from '../perception/attention.ts'
import type { Projections } from '../perception/projection.ts'
import type { Cue, Image } from '../perception/evidence.ts'
import { hz } from '../world/types.ts'
import { Pending } from './pending.ts'
import type { Decision, Packet } from './controller.ts'

export type Pace = { focus: Focus; reconsider: 2 | 4 | 8 }
export type Response = Decision & Pace
export type Schedule = {
  policy: 'periodic' | 'local'
  watchStart?: boolean
  images: number
}
export type Dispatch = { serial: number; packet: Packet }

// Install after the opening observation. Run owns sampling. This scheduler
// owns one actor's inbox, requested wake time and in-flight decision only.
export class Scheduler {
  readonly watch: Watch
  readonly counts = { requests: 0, attachments: 0, stale: 0, delayedWords: 0, pauses: 0 }
  private run: Run
  private id: string
  private slot: Pending
  private schedule: Schedule
  private next = Infinity
  private wake = Infinity
  private sensations: Cue[] = []
  private triggers = new Set<Trigger>()
  private retained?: { image: Image; priority: number }
  private dispatched?: Packet
  private pausedAt = -1
  private ended = false

  constructor(run: Run, depth: Projections, id: string, schedule: Schedule) {
    const channel = run.channel(id)
    const start = channel.latest?.selected
    if (!start || start.tick !== run.world.state.tick || channel.sight?.tick !== start.tick)
      throw Error('Missing opening observation')
    if (!Number.isSafeInteger(schedule.images) || schedule.images < 1)
      throw Error('Invalid image limit')
    this.run = run
    this.id = id
    this.schedule = schedule
    this.slot = new Pending(run, depth, id)
    this.watch = new Watch(
      start.self,
      channel.sight,
      (a, b, ignoreWithin) => depth.change(id, a, b, ignoreWithin),
      schedule.watchStart,
    )
    channel.attention = this.watch
  }

  get busy() {
    return this.slot.busy
  }
  get remaining() {
    return this.schedule.images - this.counts.attachments
  }

  private keep(image: Image, priority: number) {
    if (!this.retained || priority > this.retained.priority) this.retained = { image, priority }
  }

  private observe(s: Selection) {
    const causes = s.triggers.filter((t) => t !== 'inspection' && t !== 'periodic')
    for (const trigger of causes) this.triggers.add(trigger)
    this.sensations.push(...s.sensations)
    // While a request is outstanding, keep a representative private view
    // of a brief change even after the rolling depth history has expired.
    if (this.busy) {
      if (causes.includes('change') || causes.includes('reveal')) this.keep(s.images.at(-1)!, 2)
      else if (causes.includes('voice')) this.keep(s.images.at(-1)!, 1)
    }
    if (causes.length && this.schedule.policy === 'local') this.wake = Math.min(this.wake, s.tick)
  }

  // These hooks bracket the one world step. Never advance time per actor.
  beforeStep() {
    const c = this.run.channel(this.id)
    const tick = this.run.world.state.tick
    if (
      !this.busy &&
      tick + 1 >= Math.min(this.next, this.wake) &&
      c.sensors.untilNextView(tick) === 1
    )
      c.inspect = true
  }

  afterStep(signalCursor: number) {
    const { run, id } = this
    const now = run.world.state.tick
    const latest = run.channel(id).latest!
    if (latest.selected.tick === now) this.observe(latest.selected)
    for (let i = signalCursor; i < run.signals.length; i++) {
      const { seat, observed } = run.signals[i]
      if (seat !== latest.seat || observed.sense !== 'hearing' || !observed.words) continue
      if (run.world.interrupt(id, 'I heard someone speak.')) {
        this.counts.pauses++
        // If a frame coincided with the onset it still shows the old pose.
        // Wait for a private body sample of the interruption before deciding.
        this.pausedAt = now
      }
    }
  }

  get ready() {
    const now = this.run.world.state.tick
    return (
      !this.ended &&
      now > this.pausedAt &&
      !this.busy &&
      this.remaining > 0 &&
      now >= Math.min(this.next, this.wake) &&
      this.run.channel(this.id).latest?.selected.tick === now
    )
  }

  request(opening?: Packet): Dispatch {
    const { run, id } = this
    if (this.busy) throw Error('Decision already pending')
    if (this.ended || (opening && this.counts.requests)) throw Error('Invalid opening')
    if (!this.remaining || (!opening && !this.ready)) throw Error('No decision due')
    const latest = run.channel(id).latest!
    const now = run.world.state.tick
    const current = latest.selected.images.at(-1)!
    const prev = this.retained?.image
    const images = prev && this.remaining > 1 && prev.tick < now ? [prev, current] : [current]
    const selection: Selection = {
      tick: now,
      self: latest.selected.self,
      sensations: this.sensations,
      images,
      triggers: this.triggers.size ? [...this.triggers] : ['periodic'],
    }
    const packet = opening ?? encode(selection, latest.personal)
    if (packet.images.length > this.remaining) throw Error('Image budget exceeded')
    if (!opening) packet.targets = packet.targets.slice(-1)
    const serial = this.slot.begin(packet)
    this.counts.requests++
    this.counts.attachments += packet.images.length
    this.counts.delayedWords += packet.sensations.filter(
      (c) => c.sense === 'hearing' && c.words && now - c.tick > 3 * hz,
    ).length
    this.dispatched = packet
    this.sensations = []
    this.triggers.clear()
    this.retained = undefined
    this.next = now + 4 * hz
    this.wake = Infinity
    return { serial, packet }
  }

  resolve(serial: number, reply: Response) {
    const { run, id } = this
    const packet = this.dispatched!
    const result = this.slot.resolve(serial, reply)
    this.dispatched = undefined
    const now = run.world.state.tick
    if (result.stale) {
      this.counts.stale++
      if (result.stale === 'life') {
        this.ended = true
        this.sensations = []
        this.triggers.clear()
        this.retained = undefined
      } else {
        // Nothing from the rejected answer becomes a fact. Re-present
        // unheard evidence from that decision alongside new local events.
        const missed = packet.sensations.filter((c) => c.sense === 'hearing')
        this.sensations.unshift(...missed)
        if (missed.length) this.triggers.add(missed.some((c) => c.words) ? 'voice' : 'sound')
        const view = packet.images.at(-2) ?? packet.images.at(-1)!
        this.keep(view, 1)
        this.wake = now
      }
    } else {
      run.channel(id).focus = reply.focus
      if (this.schedule.policy === 'local') this.next = now + reply.reconsider * hz
    }
    return result
  }

  abort() {
    this.slot.abort()
  }
}
