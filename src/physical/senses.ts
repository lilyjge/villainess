// The private boundary. No body or geom handles, world transforms, support
// labels, future commands, unspoken text, or hidden action candidates cross it.
import type { PhysicalWorld } from './world.ts'
import { hz, sub, xyz, type Vec } from './schema.ts'
import { skin } from './touch.ts'
import { local, occlusion } from './contact.ts'
import { articulate, unitTicks } from '../world/acoustics.ts'
import { endUnit, integrate, type Ear } from '../world/masking.ts'
import type { Image, Sound } from '../perception/evidence.ts'

export const timing = {
  clock: hz,
  eye: { period: 10, delay: 2 },
  body: { period: 1, delay: 1 },
  ear: { period: 1, delay: 1, history: hz },
}
export type Camera = (w: PhysicalWorld, actor: number) => Pick<Image, 'width' | 'height' | 'png'>
export const phase = (actor: number) => (actor * 3) % timing.eye.period
export const exposed = (actor: number, tick: number) => tick % timing.eye.period === phase(actor)

const round = (x: number) => Math.round(x * 1000) / 1000
const triple = (v: Vec) => v.map(round) as Vec
function proprioception(w: PhysicalWorld, actor: number) {
  const r = w.rigs[actor],
    d = w.data
  const joints = r.axes.map((a) => ({
    name: a.name,
    angle: round(d.qpos[a.q]),
    speed: round(d.qvel[a.v]),
    effort: round(d.actuator_force[a.u]),
  }))
  const touch = skin(w, actor)
  const prefix = 'p' + actor + '_'
  const bodies = w.model.geom_bodyid
  const impacts = []
  for (const hit of w.impacts) {
    for (const surface of [hit.a, hit.b]) {
      const id = bodies[surface],
        name = w.names[id]
      if (!name.startsWith(prefix) || hit.peak < 0.005) continue
      const direction = surface === hit.b ? 1 : -1
      const impulse = local(w, id, hit.impulse)
      impacts.push({
        segment: name.slice(prefix.length),
        at: triple(local(w, id, sub(hit.point, xyz(d.xpos, id)))),
        peakN: round(hit.peak),
        impulse: triple([direction * impulse[0], direction * impulse[1], direction * impulse[2]]),
      })
    }
  }
  return {
    tick: w.tick,
    joints,
    touch,
    impacts,
    angularVelocity: triple(xyz(d.sensordata, 2 * actor)),
    specificForce: triple(xyz(d.sensordata, 2 * actor + 1)),
    up: triple(local(w, r.head, [0, 1, 0])),
  }
}
export type BodySample = ReturnType<typeof proprioception>
type Listener = {
  ear: Ear
  body?: BodySample
  pending?: BodySample
  queue?: BodySample[]
  image?: Image
  exposure?: Image
  sounds: Sound[]
}
export type History = { tick: number; listeners: Listener[]; touching: string[] }
type Acoustic = {
  point: Vec
  level: number
  sound: Sound['sound']
  actor?: number
  words?: string
  stream?: string
}
function transmit(w: PhysicalWorld, history: History) {
  const events: Acoustic[] = []
  // Voice deadlines are measured from the onset of the first motor tick.
  for (const [i, c] of w.commands.entries()) {
    if (
      c.kind !== 'speak' ||
      w.tick <= c.at ||
      w.tick > Math.min(c.cancelled ?? Infinity, c.at + c.duration)
    )
      continue
    const part = articulate({ text: c.words, volume: 'normal' }, c.at)?.parts.find(
      (p) => p.tick >= w.tick,
    )
    if (!part) continue
    events.push({
      point: xyz(w.data.site_xpos, w.rigs[c.actor].eye),
      actor: c.actor,
      stream: String(i),
      level: c.level,
      sound: 'voice',
      words: part.tick === w.tick ? part.text : undefined,
    })
  }
  const hits: string[] = []
  for (const c of w.impacts) {
    const key = c.a + '/' + c.b
    if (c.peak > 0.005) hits.push(key)
    if (w.tick < 4 || c.peak < 5 || history.touching.includes(key)) continue
    const step = [c.a, c.b].some((g) => /_(Foot|Toe)_/.test(w.names[w.model.geom_bodyid[g]]))
    events.push({
      point: c.point,
      level: Math.min(68, (step ? 22 : 32) + 10 * Math.log10(c.peak)),
      sound: step ? 'step' : 'knock',
    })
  }
  history.touching = hits
  return events
}
function listen(w: PhysicalWorld, actor: number, listener: Listener, events: Acoustic[]) {
  const { ear, sounds } = listener,
    r = w.rigs[actor],
    tick = w.tick
  const at = xyz(w.data.site_xpos, r.ear)
  const channels = events.flatMap((e) => {
    if (e.actor === actor) return []
    const v = sub(e.point, at)
    const level =
      e.level - 20 * Math.log10(Math.max(1, Math.hypot(...v))) - occlusion(w, at, e.point)
    if (level < 20) return []
    const [x, , z] = local(w, r.head, v)
    return [{ e, level, bearing: Math.atan2(x, z) }]
  })
  integrate(
    ear,
    tick,
    channels.flatMap(({ e, level, bearing }) =>
      e.stream ? [{ stream: e.stream, level, bearing }] : [],
    ),
  )
  for (const { e, level, bearing: a } of channels) {
    if (e.stream && !e.words) continue
    const sound: Sound = {
      tick,
      sense: 'hearing',
      sound: e.sound,
      bearing:
        Math.abs(a) < Math.PI / 4
          ? 'ahead'
          : Math.abs(a) > Math.PI * 0.75
            ? 'behind'
            : a > 0
              ? 'left'
              : 'right',
      strength: level < 34 ? 'faint' : level < 53 ? 'clear' : 'loud',
    }
    if (e.words && e.stream && level >= 34) {
      const heard = ear.evidence.find((v) => v.stream === e.stream)
      if (heard && 2 * (heard.audible - heard.masked) > unitTicks(e.words)) sound.words = e.words
      else sound.masked = true
    }
    sounds.push(sound)
  }
  for (const e of events) if (e.stream && e.words) endUnit(ear, e.stream)
  // Discard evidence from cancelled voices even if no sound reached the ear.
  ear.evidence = ear.evidence.filter((v) => events.some((e) => e.stream === v.stream))
  while (sounds[0] && sounds[0].tick <= tick - timing.ear.history - timing.ear.delay) sounds.shift()
}
export type Personal = {
  tick: number
  image?: Image
  body?: BodySample
  sounds: Sound[]
  actions: readonly (typeof actions)[number][]
}
const actions = [
  'joint',
  'reach',
  'pixel',
  'grip',
  'gaze',
  'step',
  'sit',
  'speak',
  'off',
  'cancel',
] as const

export class Senses {
  private state: History
  private capabilities: Personal['actions'][]
  constructor(w: PhysicalWorld, saved?: History, camera?: Camera) {
    if (saved && (saved.tick !== w.tick || saved.listeners.length !== w.rigs.length))
      throw Error('Wrong sensory clock')
    this.capabilities = w.fixture.people.map((p) =>
      p.anatomy === 'adult' ? ['joint', 'speak', 'off', 'cancel'] : actions,
    )
    this.state = saved
      ? structuredClone(saved)
      : {
          tick: w.tick - 1,
          listeners: w.rigs.map(() => ({ ear: { evidence: [] }, sounds: [] })),
          touching: [],
        }
    if (!saved) this.sample(w, camera)
  }
  save() {
    return structuredClone(this.state)
  }
  sample(w: PhysicalWorld, camera?: Camera) {
    if (this.state.tick + 1 !== w.tick) throw Error('Sample once per simulation tick')
    this.state.tick = w.tick
    const events = transmit(w, this.state)
    this.state.listeners.forEach((l, i) => {
      const delay = w.fixture.people[i].senseDelay ?? timing.body.delay
      if (w.tick) {
        const packet = proprioception(w, i)
        if (!delay) l.body = packet
        else if (delay === 1) {
          if (l.pending) l.body = l.pending
          l.pending = packet
        } else {
          const queue = (l.queue ??= [])
          queue.push(packet)
          if (queue[0].tick + delay <= w.tick) l.body = queue.shift()
        }
      }
      listen(w, i, l, events)
      if (l.exposure && l.exposure.tick + timing.eye.delay <= w.tick) {
        l.image = l.exposure
        delete l.exposure
      }
      if (camera && exposed(i, w.tick)) {
        const { width, height, png } = camera(w, i)
        l.exposure = { width, height, png, tick: w.tick, frame: w.tick }
      }
    })
  }
  // Copies prevent motor-side mutation of a listener's history.
  read(actor: number): Personal {
    const l = this.state.listeners[actor],
      tick = this.state.tick
    return structuredClone({
      tick,
      actions: this.capabilities[actor],
      image: l.image,
      body: l.body,
      sounds: l.sounds.filter((s) => s.tick + timing.ear.delay <= tick),
    })
  }
}
