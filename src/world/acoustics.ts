import { angle, clamp, distance } from '../core/plan.ts'
import { torso } from './posture.ts'
import { obstructs, throughWall } from './geometry.ts'
import { endUnit, integrate, type Channel } from './masking.ts'
import type { Body, Event, State, Utterance, Voice, XYZ } from './types.ts'
import type { Sound } from '../perception/evidence.ts'

export type Familiar = ReadonlyMap<string, string>
const levels = { call: 74, normal: 59, whisper: 37, step: 36, knock: 46, slide: 50 }

function acoustics(s: State, p: Body, at: XYZ, source: number) {
  const ear = torso(p, 1.55)
  const r = Math.hypot(distance(ear, at), ear.y - at.y)
  let loss = 20 * Math.log10(Math.max(1, r))
  if (throughWall(ear, at, s)) loss += 31
  for (const panel of s.panels) if (!panel.open && obstructs(ear, at, panel)) loss += panel.loss
  const bearing = angle(Math.atan2(at.x - ear.x, at.z - ear.z) - p.yaw - p.gaze.yaw)
  return { level: source - loss, bearing }
}

// Sample all sounding mouths after bodies move and before any of this
// tick's words finish. No use of unsounded text, total duration or goals.
export function listenTogether(s: State) {
  const mouths = s.people.flatMap((p) =>
    p.utterance
      ? [
          {
            stream: p.id,
            at: torso(p, 1.53),
            source: levels[p.utterance.volume],
            ends: p.utterance.parts[0].tick === s.tick,
          },
        ]
      : [],
  )
  const masked = new Map<string, string[]>()
  for (const p of s.people) {
    const voices: Channel[] = []
    for (const { stream, at, source } of mouths)
      if (stream !== p.id) {
        const sound = acoustics(s, p, at, source)
        if (sound.level >= 20) voices.push({ stream, ...sound })
      }
    if (!voices.length && !p.ear) continue
    const ear = (p.ear ??= { evidence: [] })
    integrate(ear, s.tick, voices)
    for (const { stream, ends } of mouths)
      if (ends && endUnit(ear, stream)) {
        const list = masked.get(stream) ?? []
        list.push(p.id)
        masked.set(stream, list)
      }
    if (!ear.focus && !ear.evidence.length) delete p.ear
  }
  return masked
}

export function hear(s: State, p: Body, e: Event, familiar?: Familiar): Sound | null {
  // The whole utterance belongs to the spectator log. When speech is
  // paced, only units that have actually sounded can reach a listener.
  if (e.kind === 'voice' && s.pacedSpeech) return null
  if ((e.kind !== 'noise' && e.kind !== 'voice' && e.kind !== 'word') || p.id === e.actor)
    return null
  const { level, bearing: a } = acoustics(
    s,
    p,
    e.at,
    levels[e.kind === 'noise' ? e.sound : e.voice.volume],
  )
  if (level < 20) return null
  const sound: Sound = {
    tick: e.tick,
    sense: 'hearing',
    sound: e.kind === 'noise' ? e.sound : 'voice',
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
  if (e.kind !== 'noise') {
    if (e.kind === 'word' && e.maskedFor?.includes(p.id)) return { ...sound, masked: true }
    if (level >= 34) sound.words = e.voice.text
    const timbre = s.people.find((b) => b.id === e.actor)?.voice
    const name = timbre && familiar?.get(timbre)
    if (name && level >= 45) sound.speaker = name
  }
  return sound
}

function duration(text: string) {
  let ticks = 0
  for (const c of text)
    ticks += /\p{Script=Han}/u.test(c) ? 12 : /[，。、！？,.!?]/u.test(c) ? 8 : 4
  return ticks
}

// Legacy articulation timing, also used by the fixed local routines.
export function speechTicks(text: string) {
  return Math.min(480, Math.max(43, duration(text)))
}

export const unitTicks = (text: string) => Math.max(7, duration(text))

// Integer offsets are accumulated left to right. An unheard suffix cannot
// speed up the opening. Keep apostrophes inside words and Han units short.
export function articulate(voice: Voice, now: number): Utterance | null {
  const units = voice.text.match(
    /\s*(?:\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}'’-])+|\S)[\p{P}\p{S}]*\s*/gu,
  )
  if (!units?.length) return null
  let tick = now
  const parts = units.map((text) => ({ text, tick: (tick += unitTicks(text)) }))
  return { volume: voice.volume, parts }
}

// A brief orienting reflex, with no information beyond the same bearing
// and intelligibility available to the listener. Never seek a hidden actor.
export function notice(s: State, p: Body, e: Event, delay: number) {
  if (p.fixation || p.glance || p.recovery || (p.speechUntil ?? 0) > s.tick || p.gaze.pitch > 0.53)
    return
  if (p.active && !['walk', 'wait'].includes(p.active.command.action)) return
  const sound = hear(s, p, e)
  if (!sound?.words || (sound.bearing !== 'left' && sound.bearing !== 'right')) return
  const offset =
    (sound.bearing === 'left' ? 1 : -1) * (p.active?.command.action === 'walk' ? 0.53 : 0.94)
  const from = { ...p.gaze }
  p.glance = { start: s.tick + delay, from, yaw: clamp(from.yaw + offset, -1.12, 1.12) }
}

export function orient(p: Body, tick: number) {
  if (!p.glance) return
  const { start, from, yaw } = p.glance
  const age = tick - start
  if (age < 0) return
  const to = age < 76 ? { yaw, pitch: 0.04 } : from
  const dx = to.yaw - p.gaze.yaw,
    dy = to.pitch - p.gaze.pitch
  const k = Math.min(1, (age < 76 ? 0.068 : 0.043) / (Math.hypot(dx, dy) || 0.01))
  p.gaze = { yaw: p.gaze.yaw + dx * k, pitch: p.gaze.pitch + dy * k }
  if (k === 1 && age >= 76) delete p.glance
}
