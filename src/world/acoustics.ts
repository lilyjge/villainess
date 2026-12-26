import { angle, clamp, distance } from '../core/plan.ts'
import { hearFloor } from './turns.ts'
import { torso } from './posture.ts'
import { bearingTo, obstructs, throughWall } from './geometry.ts'
import { endUnit, integrate, type Channel } from './masking.ts'
import type { Body, Event, State, Utterance, Voice, XYZ } from './types.ts'
import type { Sound } from '../perception/evidence.ts'

export type Familiar = ReadonlyMap<string, string>
const levels = { call: 74, normal: 59, whisper: 37, step: 36, knock: 46, slide: 50 }

function acoustics(s: State, p: Body, at: XYZ, source: number) {
  const ear = torso(p, 1.55)
  const r = Math.hypot(distance(ear, at), ear.y - at.y)
  const spread = 20 * Math.log10(Math.max(1, r))
  let loss = spread
  if (throughWall(ear, at, s)) loss += 31
  for (const panel of s.panels) if (!panel.open && obstructs(ear, at, panel)) loss += panel.loss
  const bearing = angle(Math.atan2(at.x - ear.x, at.z - ear.z) - p.yaw - p.gaze.yaw)
  return { level: source - loss, bearing, range: r, barrier: loss - spread }
}

export type Noise = Extract<Event, { kind: 'noise' }>
export function transmitted(s: State, p: Body, e: Noise) {
  const received = acoustics(s, p, e.at, e.level ?? levels[e.sound])
  if (received.level >= 20) return received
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
        if (sound.level >= 20) voices.push({ stream, level: sound.level, bearing: sound.bearing })
      }
    if (s.turnTaking) hearFloor(p, s.tick, voices)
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
    e.kind === 'noise' ? (e.level ?? levels[e.sound]) : levels[e.voice.volume],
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
  if (
    p.fixation ||
    (p.glance && p.glance.passing === undefined && p.glance.rhythm === undefined) ||
    p.recovery ||
    (p.speechUntil ?? 0) > s.tick ||
    p.gaze.pitch > 0.53
  )
    return
  if (p.active && !['walk', 'wait'].includes(p.active.command.action)) return
  const sound = hear(s, p, e)
  if (!sound?.words || sound.bearing === 'behind') return
  const side = sound.bearing === 'left' ? 1 : sound.bearing === 'right' ? -1 : 0
  const walking = p.active?.command.action === 'walk'
  if (!side && (!s.socialGaze || walking)) return
  const offset = side * (walking ? 0.53 : 0.94)
  const from = { ...(p.glance?.from ?? p.gaze) }
  p.glance = { start: s.tick + delay, from, yaw: clamp(p.gaze.yaw + offset, -1.12, 1.12) }
  if (s.socialGaze) {
    p.glance.sector = { side, heading: p.yaw + p.gaze.yaw }
    if (s.socialGaze === 'motion') p.glance.sector.heard = s.tick
  }
}

// A brief search after an abrupt local sound. Use only the same coarse
// auditory evidence available to this listener. Looking for the source
// cannot reveal a hidden object's position or identity.
export function startle(p: Body, sound: Sound | null, delay: number) {
  if (
    !sound ||
    sound.sound !== 'knock' ||
    sound.strength === 'faint' ||
    sound.bearing === 'behind' ||
    p.fixation ||
    p.glance ||
    p.recovery ||
    p.bend ||
    p.utterance ||
    p.head ||
    (p.active && !['walk', 'wait'].includes(p.active.command.action))
  )
    return
  const walking = p.active?.command.action === 'walk'
  if (walking && sound.strength === 'clear' && delay % 3 === 0) return
  const side = sound.bearing === 'left' ? 1 : sound.bearing === 'right' ? -1 : 0
  p.glance = {
    start: sound.tick + delay,
    from: { ...p.gaze },
    yaw: clamp(p.gaze.yaw + side * (walking ? 0.52 : 0.94), -1.12, 1.12),
    sound: sound.strength === 'clear' ? 31 : 50,
  }
}

export function validGlance(p: Body, s: State) {
  const g = p.glance
  if (g === undefined) return true
  if (
    !g ||
    !g.from ||
    !s.responsive ||
    !Number.isSafeInteger(g.start) ||
    g.start < 0 ||
    g.start > s.tick + 24 ||
    ![g.from.yaw, g.from.pitch, g.yaw].every(Number.isFinite)
  )
    return false
  const { sector, patch } = g
  if (g.rhythm !== undefined)
    return (
      !!s.socialGaze &&
      !sector &&
      !patch &&
      g.start <= s.tick &&
      g.indicated === undefined &&
      g.called === undefined &&
      g.passing === undefined &&
      g.sound === undefined &&
      Number.isSafeInteger(g.rhythm) &&
      g.rhythm >= 41 &&
      g.rhythm <= 51 &&
      Math.abs(g.yaw) <= 1.53
    )
  if (g.sound !== undefined)
    return (
      !!s.dynamics &&
      !sector &&
      !patch &&
      g.indicated === undefined &&
      g.called === undefined &&
      g.passing === undefined &&
      (g.sound === 31 || g.sound === 50) &&
      Math.abs(g.yaw) <= 1.12
    )
  if (
    g.called !== undefined &&
    (!s.socialGaze ||
      g.indicated !== undefined ||
      g.passing !== undefined ||
      !Number.isSafeInteger(g.called) ||
      g.called < 80 ||
      g.called > 126 ||
      Math.abs(g.yaw) > 1.12)
  )
    return false
  if (g.indicated !== undefined)
    return (
      !!s.socialGaze &&
      !sector &&
      !patch &&
      g.passing === undefined &&
      g.start <= s.tick &&
      Number.isSafeInteger(g.indicated) &&
      g.indicated > 0 &&
      g.indicated <= 60 &&
      Math.abs(g.yaw) <= 1.12
    )
  if (g.passing !== undefined)
    return (
      !sector &&
      !!s.socialGaze &&
      g.start <= s.tick &&
      Number.isSafeInteger(g.passing) &&
      g.passing >= 0 &&
      g.passing <= 60 &&
      !!patch &&
      [patch.x, patch.y, patch.z].every(Number.isFinite)
    )
  if (sector === undefined) return patch === undefined
  if (
    !s.socialGaze ||
    !sector ||
    ![-1, 0, 1].includes(sector.side) ||
    !Number.isFinite(sector.heading) ||
    (s.socialGaze === 'motion'
      ? !Number.isSafeInteger(sector.heard) ||
        sector.heard! < 0 ||
        sector.heard! > s.tick ||
        sector.heard! >= g.start ||
        g.start - sector.heard! > 24
      : sector.heard !== undefined)
  )
    return false
  return (
    patch === undefined ||
    (!!patch && g.start <= s.tick && [patch.x, patch.y, patch.z].every(Number.isFinite))
  )
}

export function orient(p: Body, tick: number) {
  if (!p.glance) return
  const { start, from, yaw, sector, patch } = p.glance
  const age = tick - start
  if (age < 0) return
  let to = from
  const duration =
    p.glance.rhythm ??
    p.glance.sound ??
    p.glance.passing ??
    p.glance.indicated ??
    p.glance.called ??
    76
  if (age < duration) {
    if (patch) {
      const goal = bearingTo(p, patch)
      // Keep the current fixation when already looking at the source.
      // Tiny changes to its silhouette should not move the whole head.
      const centred =
        sector?.side === 0 &&
        sector.heard !== undefined &&
        Math.hypot(goal.yaw - from.yaw, goal.pitch - from.pitch) < 0.052
      if (!centred) to = { yaw: clamp(goal.yaw, -1.12, 1.12), pitch: clamp(goal.pitch, -0.62, 0.7) }
    } else if (p.glance.sound)
      to = { yaw, pitch: p.active?.command.action === 'walk' ? 0.25 : 0.41 }
    else if (sector?.side !== 0) to = { yaw, pitch: 0.04 }
  }
  const dx = to.yaw - p.gaze.yaw,
    dy = to.pitch - p.gaze.pitch
  const k = Math.min(1, (age < duration ? 0.068 : 0.043) / (Math.hypot(dx, dy) || 0.01))
  p.gaze = { yaw: p.gaze.yaw + dx * k, pitch: p.gaze.pitch + dy * k }
  if (k === 1 && age >= duration) delete p.glance
}
