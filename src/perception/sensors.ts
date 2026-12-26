import { angle, distance } from '../core/plan.ts'
import { held, obstructs, throughWall } from '../world/geometry.ts'
import type { Body, Command, Event, Hand, State } from '../world/types.ts'
import type { Observation, Self, Sight, Sound } from './evidence.ts'

export type Vision = (
  s: State,
  p: Body,
  frame: number,
) => Pick<Sight, 'width' | 'height' | 'png' | 'luma'> | null
export type Familiar = ReadonlyMap<string, string>
const levels = { call: 74, normal: 59, whisper: 37, step: 36, knock: 46, slide: 50 }

export function hear(s: State, p: Body, e: Event, familiar?: Familiar): Sound | null {
  if ((e.kind !== 'noise' && e.kind !== 'voice') || p.id === e.actor) return null
  const ear = { x: p.x, y: 1.55, z: p.z }
  const r = Math.hypot(distance(ear, e.at), ear.y - e.at.y)
  let loss = 20 * Math.log10(Math.max(1, r))
  if (throughWall(ear, e.at, s)) loss += 31
  for (const panel of s.panels) if (!panel.open && obstructs(ear, e.at, panel)) loss += panel.loss
  const level = levels[e.kind === 'voice' ? e.voice.volume : e.sound] - loss
  if (level < 20) return null
  const a = angle(Math.atan2(e.at.x - p.x, e.at.z - p.z) - p.yaw - p.gaze.yaw)
  const sound: Sound = {
    tick: e.tick,
    sense: 'hearing',
    sound: e.kind === 'voice' ? 'voice' : e.sound,
    bearing:
      Math.abs(a) < Math.PI / 4
        ? 'ahead'
        : Math.abs(a) > (3 * Math.PI) / 4
          ? 'behind'
          : a > 0
            ? 'left'
            : 'right',
    strength: level < 34 ? 'faint' : level < 53 ? 'clear' : 'loud',
  }
  if (e.kind === 'voice') {
    if (level >= 34) sound.words = e.voice.text
    const timbre = s.people.find((b) => b.id === e.actor)?.voice
    const name = timbre && familiar?.get(timbre)
    if (name && level >= 45) sound.speaker = name
  }
  return sound
}

function activity(c?: Command): Self['activity'] {
  return !c || c.action === 'unsupported' ? 'idle' : c.action
}

function proprioception(s: State, p: Body): Self {
  const load = (hand: Hand) => {
    const item = held(s, p, hand)
    return !item ? 'empty' : item.kg > p.lift * 0.5 ? 'heavy load' : 'light load'
  }
  return {
    sense: 'body',
    tick: s.tick,
    activity: activity(p.active?.command),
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

// Run once at the end of each simulated tick. Speech and touch are onsets,
// temperature has its own clock, and only the visual clock invokes the camera.
export class Sensors {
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
  sample(s: State, p: Body, events: Event[]) {
    const observations: Observation[] = []
    for (const e of events) {
      if (e.actor === p.id && e.kind === 'touch') {
        const { site, direction, strength } = e.touch
        observations.push({ sense: 'touch', tick: e.tick, site, direction, strength })
      }
      if (e.actor === p.id && (e.kind === 'move' || e.kind === 'gaze')) this.moved = true
      const sound = hear(s, p, e, this.familiar)
      if (sound) observations.push(sound)
    }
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
    if (!this.frame || s.tick % this.interval === this.phase) {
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
        moving: this.moved || p.active?.command.action === 'bow' || p.motion > 0.01,
      })
      this.moved = false
    }
    return observations
  }
}
