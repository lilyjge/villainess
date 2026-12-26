// Spectator only. Select from visible performances on the current tick.
// There is no script, look-ahead, private evidence, or effect on a person.
import { angle, architecture, crosses, distance, rect } from '../core/plan.ts'
import { torso } from '../world/posture.ts'
import { obstructs } from '../world/geometry.ts'
import { contactTick, hz, type Body, type State } from '../world/types.ts'

type Framing = 'walk' | 'voice' | 'hands' | 'gesture' | 'rest'
const priority = { hands: 5, gesture: 4, voice: 3, walk: 2, rest: 1 }
function activity(p: Body, tick: number): Framing {
  const action = p.active?.command
  if (action?.action === 'sit' || action?.action === 'stand') return 'gesture'
  if (action && ('at' in action || action.action === 'switch')) return 'hands'
  if (action?.action === 'bow' || action?.action === 'point') return 'gesture'
  if ((p.speechUntil ?? 0) > tick || action?.action === 'speak') return 'voice'
  return p.motion > 0.12 ? 'walk' : 'rest'
}
function composition(kind: Framing) {
  if (kind === 'hands') return { height: 1.55, tilt: 0.25, side: 1.1 }
  if (kind === 'voice') return { height: 1.32, tilt: 0.06, side: 0.61 }
  if (kind === 'gesture') return { height: 2.08, tilt: 0.11, side: 0.5 }
  return { height: kind === 'walk' ? 2.92 : 2.43, tilt: 0.17, side: 0.72 }
}
const garden = [
  architecture.plumBed,
  architecture.peonyBed,
  architecture.westGrove,
  architecture.eastGrove,
  architecture.westBed,
  architecture.eastBed,
]
function framing(s: State, seat: number, kind: Framing, narrow: boolean, existing: number) {
  const p = s.people[seat]
  const c = p.active?.command
  const hand = c && c.action !== 'sit' && 'at' in c ? (p.active?.contactAt ?? c.at) : undefined
  const { height, tilt, side } = composition(kind)
  const dist = height * 2 * (narrow ? 1.23 : 1)
  const pull = hand ? Math.min(0.34, 0.22 / Math.max(0.01, distance(p, hand))) : 0
  const chest = torso(p, kind === 'walk' ? 0.98 : 1.32)
  const center = {
    x: chest.x + (hand ? pull * (hand.x - chest.x) : 0),
    z: chest.z + (hand ? pull * (hand.z - chest.z) : 0),
    y: chest.y,
  }
  const preferred = angle(p.yaw + (kind === 'voice' ? p.gaze.yaw * 0.56 : 0))
  const bias = c && 'hand' in c && c.hand === 'left' ? 1 : -1
  const offsets = [
    side * bias,
    -side * bias,
    0.2 * bias,
    1.4 * bias,
    -1.4 * bias,
    2.2 * bias,
    -2.2 * bias,
  ]
  // Screen candidates against foreground bodies and opaque scenery.
  // Room panels have a cutaway, so prefer a clear angle but allow them.
  let best = Infinity,
    yaw = preferred,
    blocked = false
  for (const [index, delta] of [existing - preferred, ...offsets].entries()) {
    const candidate = angle(preferred + delta)
    const eye = {
      x: center.x + dist * Math.sin(candidate) * Math.cos(tilt),
      z: center.z + dist * Math.cos(candidate) * Math.cos(tilt),
      y: center.y + dist * Math.sin(tilt),
    }
    const people = s.people.some((o) => o !== p && crosses(eye, center, rect(o.x, o.z, 0.7, 0.7)))
    const trees = !s.floor && garden.some((b) => crosses(eye, center, b))
    const panel = s.panels.some((w) => !w.open && obstructs(eye, center, w))
    if (index === 0) {
      blocked = people || trees
      continue
    }
    const weight = (people ? 100 : 0) + (trees ? 26 : 0) + (panel ? 2 : 0) + index * 1.2
    if (weight < best) {
      best = weight
      yaw = candidate
    }
    if (weight === 1.2) break
  }
  return {
    yaw,
    height,
    tilt,
    blocked,
    x: center.x - chest.x,
    z: center.z - chest.z,
    y: kind === 'walk' ? 0.18 : kind === 'gesture' ? 0.19 : kind === 'hands' ? 0.03 : 0,
  }
}

export class ActionCamera {
  private subject = -1
  private kind: Framing = 'rest'
  private since = -Infinity
  private previous = -Infinity
  private yaw = 0
  private lastCut = -Infinity
  private seen = new Map<number, number>()
  reset() {
    this.previous = this.since = this.lastCut = -Infinity
    this.subject = -1
    this.seen.clear()
  }
  follow(s: State, selected: number, narrow = false) {
    const now = s.tick
    if (now < this.previous || now - this.previous > hz) this.reset()
    this.previous = now
    const modes = s.people.map((p) => activity(p, now))
    const elapsed = now - this.since
    const current = modes[this.subject]
    const ordered = modes
      .map((kind, i) => {
        const time = this.seen.get(i) ?? -Infinity
        const recent = now - time < 5 * hz && i !== this.subject
        const preference = i === this.subject || (this.subject === -1 && i === selected)
        const rotate = elapsed >= 7 * hz && i === this.subject && kind !== 'hands'
        return {
          i,
          kind,
          time,
          score: priority[kind] * 10 + (preference ? 1 : 0) - (recent ? 3 : 0) - (rotate ? 12 : 0),
        }
      })
      .sort((a, b) => b.score - a.score || a.time - b.time)
    const next = ordered[0]
    const urgent = next.kind === 'hands' && current !== 'hands'
    const dwell = urgent ? 1.15 : current === 'rest' ? 3.0 : 3.6
    const change = next.i !== this.subject && now - this.lastCut >= dwell * hz
    if (change) {
      this.subject = next.i
      this.since = now
    }
    const person = s.people[this.subject]
    const mode = modes[this.subject]
    const justReaching =
      mode === 'hands' && person.active && now - person.active.start <= contactTick
    const revise = mode !== this.kind && now - this.lastCut >= (justReaching ? 1.15 : 4.2) * hz
    if (change || revise) this.kind = mode
    const pose = framing(s, this.subject, this.kind, narrow, this.yaw)
    // Hold the angle within a shot. Reframe after a sustained turn, rather
    // than spinning the spectator around a walker at every bend.
    const turn = Math.abs(angle(this.yaw - person.yaw)) > 1.98
    const cut = !!(
      change ||
      revise ||
      ((turn || pose.blocked) &&
        Math.abs(angle(pose.yaw - this.yaw)) > 0.38 &&
        now - this.lastCut >= (pose.blocked ? 2.1 : 4) * hz)
    )
    if (cut) {
      this.yaw = pose.yaw
      this.lastCut = now
    }
    this.seen.set(this.subject, now)
    return { ...pose, yaw: this.yaw, seat: this.subject, kind: this.kind, cut }
  }
}
