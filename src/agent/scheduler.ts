import type { Run } from '../perception/run.ts'
import { encode } from '../perception/adapter.ts'
import type { Glimpses } from '../perception/glimpse.ts'
import { Watch } from '../perception/watch.ts'
import { picture, type Focus, type Selection, type Trigger } from '../perception/attention.ts'
import type { Projections } from '../perception/projection.ts'
import type { Cue, Image } from '../perception/evidence.ts'
import { durations } from '../core/gait.ts'
import { hz, exchangeTicks, handTicks } from '../world/types.ts'
import { Pending, type Volition } from './pending.ts'
import type { Decision, Packet } from './controller.ts'

export const quietTicks = 60 * hz

export type Pace = { focus: Focus; reconsider: 2 | 4 | 8 }
export type Response = Decision & Pace
export type Schedule = {
  policy: 'periodic' | 'local' | 'deliberate'
  legacyCourt?: boolean
  coordinated?: boolean
  watchStart?: boolean
  glimpses?: boolean | 'edges'
  briefMotion?: boolean
  detailOnRequest?: boolean
  predictMotion?: boolean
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
  private reminders = new Set<number>()
  private next = Infinity
  private wake = Infinity
  private sensations: Cue[] = []
  private triggers = new Set<Trigger>()
  private retained?: { image: Image; priority: number }
  private glimpses?: Glimpses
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
    this.slot = new Pending(run, depth, id, schedule.coordinated)
    this.watch = new Watch(
      start.self,
      channel.sight,
      (a, b, ignoreWithin) =>
        depth.change(id, a, b, ignoreWithin, schedule.detailOnRequest, schedule.predictMotion),
      schedule.watchStart,
    )
    channel.attention = this.watch
    if (schedule.glimpses) {
      this.glimpses = depth.glimpses(id, schedule.briefMotion, schedule.glimpses === 'edges')
      const p = run.world.body(id)
      this.glimpses.observe(channel.sight, channel.focus === 'busy', p.yaw + p.gaze.yaw)
    }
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
    if (causes.length && this.schedule.policy !== 'periodic')
      this.wake = Math.min(this.wake, s.tick)
  }

  private due() {
    if (
      this.schedule.policy !== 'deliberate' ||
      this.wake <= this.next ||
      this.reminders.has(this.next)
    )
      return Math.min(this.next, this.wake)
    // Coalesce a quiet check just before a predictable end. Never
    // postpone a new voice or other event for this optimization.
    const a = this.run.world.body(this.id).active
    if (!a) return this.next
    const c = a.command
    const duration =
      'ticks' in c
        ? c.ticks
        : 'at' in c && c.action !== 'sit'
          ? handTicks(c, a)
          : c.action === 'switch'
            ? exchangeTicks
            : c.action === 'bow'
              ? durations.bow * hz
              : 0
    const stroke = a.stroke
    const end = stroke
      ? (stroke.stopped ?? stroke.start + stroke.prepare + stroke.drive) + stroke.recover
      : a.start + duration
    return end > this.next && end - this.next <= hz / 4 ? Math.min(end, this.wake) : this.next
  }

  // These hooks bracket the one world step. Never advance time per actor.
  beforeStep() {
    const c = this.run.channel(this.id)
    const tick = this.run.world.state.tick
    if (!this.busy && tick + 1 >= this.due() && c.sensors.untilNextView(tick) === 1)
      c.inspect = true
  }

  afterStep(signalCursor: number) {
    const { run, id } = this
    const now = run.world.state.tick
    const latest = run.channel(id).latest!
    if (latest.selected.tick === now) this.observe(latest.selected)
    if (this.glimpses) {
      const channel = run.channel(id)
      if (channel.sight?.tick === now) {
        const p = run.world.body(id)
        this.glimpses.observe(channel.sight, channel.focus === 'busy', p.yaw + p.gaze.yaw)
      }
    }
    if (this.schedule.policy === 'deliberate') return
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

  // Two independent sightings can attract a passing glance even if
  // every pixel of a stationary figure fits the predicted camera motion.
  noticed() {
    const sight = this.run.channel(this.id).sight
    if (!sight || sight.tick !== this.run.world.state.tick) return
    this.triggers.add('reveal')
    this.keep(picture(sight), 2)
    this.wake = Math.min(this.wake, sight.tick)
  }

  progress() {
    this.triggers.add('progress')
    this.wake = Math.min(this.wake, this.run.world.state.tick)
  }

  get ready() {
    const now = this.run.world.state.tick
    return (
      !this.ended &&
      now > this.pausedAt &&
      !this.busy &&
      this.remaining > 0 &&
      now >= this.due() &&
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
    const glimpse = this.glimpses?.take(now)
    if (!opening && glimpse && this.remaining > 1 && (this.retained?.priority ?? 0) < 2) {
      this.keep(glimpse, 2)
      this.triggers.add('change')
    }
    const prev = this.retained?.image
    const images = prev && this.remaining > 1 && prev.tick < now ? [prev, current] : [current]
    for (const tick of this.reminders) {
      if (tick <= now) {
        this.triggers.add('reminder')
        this.reminders.delete(tick)
      }
    }
    const selection: Selection = {
      tick: now,
      self: latest.selected.self,
      sensations: this.sensations,
      images,
      triggers: this.triggers.size ? [...this.triggers] : ['periodic'],
    }
    const packet = opening ?? encode(selection, latest.personal)
    const motion = this.glimpses?.takeMotion(now)
    if (motion) Object.assign(packet.personal, { briefMotion: motion })
    if (packet.images.length > this.remaining) throw Error('Image budget exceeded')
    if (!opening || this.schedule.policy === 'deliberate') packet.targets = packet.targets.slice(-1)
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

  refresh(serial: number) {
    const latest = this.run.channel(this.id).latest!
    const packet = encode(
      {
        ...latest.selected,
        images: latest.selected.images.slice(-1),
        sensations: this.sensations,
      },
      latest.personal,
    )
    this.slot.refresh(serial, packet)
    return packet
  }

  finish(serial: number, reply: (Volition & { reconsiderAfterSeconds: number | null }) | null) {
    const result = this.slot.finish(serial, reply)
    this.dispatched = undefined
    if (result.status === 'expired') this.ended = true
    const now = this.run.world.state.tick
    const seconds = reply?.reconsiderAfterSeconds
    if (this.schedule.legacyCourt) {
      this.next = now + Math.ceil(Math.min(seconds ?? 8, 8) * hz)
    } else {
      // A voice or quiet check can open a turn early without consuming
      // the actor's future requests. Merge reminders due on the same view.
      if (seconds != null) this.reminders.add(now + Math.ceil(seconds * hz))
      this.next = Math.min(now + quietTicks, ...this.reminders)
    }
    if (!reply) this.wake = now
    return result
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
