import { eyeLevel, measured } from '../core/body.ts'
import { Listening } from './listening.ts'
import { orderOf } from '../world/sequence.ts'
import { seatTicks } from '../world/posture.ts'
import { feltWork } from '../world/effort.ts'
import { handMass } from '../world/geometry.ts'
import { contactTick } from '../world/types.ts'
import type { Body, Command, Event, Hand, State } from '../world/types.ts'
import { hear, type Familiar } from '../world/acoustics.ts'
import type { Observation, Self, Sight, Sound } from './evidence.ts'
export { hear, type Familiar } from '../world/acoustics.ts'

export type Vision = (
  s: State,
  p: Body,
  frame: number,
) => Pick<Sight, 'width' | 'height' | 'png' | 'luma'> | null
function activity(c?: Pick<Command, 'action'>): Self['activity'] {
  return !c || c.action === 'unsupported' ? 'idle' : c.action
}

function proprioception(s: State, p: Body): Self {
  const exertion = feltWork(p.work)
  const load = (hand: Hand) => {
    const kg = handMass(s, p, hand)
    return !kg ? 'empty' : kg > p.lift * 0.5 ? 'heavy load' : 'light load'
  }
  const a = p.active,
    c = a?.command,
    order = orderOf(p)
  let offering: Self['offering']
  if (a && c?.action === 'offer' && c.holdTicks !== undefined) {
    const left = a.start + contactTick + c.holdTicks - s.tick
    offering = {
      hand: c.hand,
      phase: !a.committed
        ? 'lifting'
        : a.released !== undefined || left <= 0
          ? 'lowering'
          : 'extended',
    }
  }
  return {
    sense: 'body',
    tick: s.tick,
    activity: activity(p.active?.command),
    ...(p.bodyScale === undefined
      ? {}
      : {
          dimensions: {
            standingEyeCm: Math.round(100 * measured(p, eyeLevel)),
            reachCm: Math.round(100 * p.reach),
            spanMm: Math.round(1000 * p.span),
          },
        }),
    ...(order
      ? {
          step: { index: order.index, total: order.total, ...(!a?.order ? { pending: true } : {}) },
        }
      : {}),
    ...(p.support
      ? {
          posture:
            p.support.descent === seatTicks
              ? 'seated'
              : c?.action === 'sit'
                ? 'lowering'
                : 'rising',
        }
      : {}),
    ...(p.bend ? { posture: 'stooping' as const } : {}),
    ...(s.pacedSpeech ? { speaking: !!p.utterance } : {}),
    ...(p.head ? { head: p.head.axis } : {}),
    ...(exertion ? { exertion } : {}),
    ...(offering ? { offering } : {}),
    hands: { left: load('left'), right: load('right') },
    last: p.last,
    paused: p.paused
      ? {
          reason: p.paused.reason,
          unfinished: activity(p.paused.remaining[0]),
          last: p.paused.last,
        }
      : null,
  }
}

// Run once at the end of each simulated tick. Speech can cross several ticks,
// temperature has its own clock, and only the visual clock invokes the camera.
export class Sensors {
  readonly listening = new Listening()
  private frame = 0
  private self = ''
  private cold = -1
  private moved = false
  private vision: Vision
  private familiar?: Familiar
  private interval: number
  private phase: number
  constructor(vision: Vision, familiar?: Familiar, interval = 10, phase = 0) {
    if (!Number.isSafeInteger(interval) || interval < 1) throw new Error('Invalid visual interval')
    if (!Number.isSafeInteger(phase) || phase < 0 || phase >= interval)
      throw new Error('Invalid visual phase')
    this.phase = phase
    this.vision = vision
    this.familiar = familiar
    this.interval = interval
  }
  untilNextView(tick: number) {
    return this.interval - ((tick + this.interval - this.phase) % this.interval)
  }
  sample(
    s: State,
    p: Body,
    events: Event[],
    capture = !this.frame || s.tick % this.interval === this.phase,
  ) {
    const observations: Observation[] = []
    const phrases: Sound[] = []
    for (const e of events) {
      if (e.actor === p.id && e.kind === 'touch') {
        const { site, direction, strength } = e.touch
        observations.push({ sense: 'touch', tick: e.tick, site, direction, strength })
      }
      if (e.actor === p.id && (e.kind === 'move' || e.kind === 'gaze')) this.moved = true
      const sound = hear(s, p, e, this.familiar)
      if (sound && e.kind === 'word') this.listening.receive(e.actor, sound, phrases)
      else if (sound) observations.push(sound)
    }
    this.listening.advance(s, phrases)
    observations.push(...phrases)
    if (p.head) this.moved = true
    const body = proprioception(s, p)
    const signature = JSON.stringify({ ...body, tick: 0 })
    if (signature !== this.self) {
      this.self = signature
      observations.push(body)
    }
    if (s.tick % 15 === 0 && this.cold !== p.cold) {
      this.cold = p.cold
      observations.push({ sense: 'cold', tick: s.tick, strength: this.cold })
    }
    if (capture) {
      const view = this.vision(s, p, ++this.frame)
      if (!view?.png || !view.luma.length) throw new Error('Missing first-person visual feed')
      const { width, height, png, luma } = view
      observations.push({
        sense: 'sight',
        tick: s.tick,
        frame: this.frame,
        width,
        height,
        png,
        luma: [...luma],
        moving:
          this.moved ||
          !!(p.support && p.support.descent < seatTicks) ||
          (!!p.brace && p.brace.age > 0 && p.brace.age < 41) ||
          p.active?.command.action === 'bow' ||
          p.motion > 0.01,
      })
      this.moved = false
    }
    return observations
  }
}
