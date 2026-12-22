import { angle, atStand, clamp, clearPath, distance, ease, hall, mix, route } from './plan.ts'
import type { Point } from './plan.ts'

export type Command =
  | { action: 'walk'; x: number; z: number }
  | { action: 'face'; yaw: number }
  | { action: 'listen' | 'bow' | 'take' | 'return' | 'idle' | 'stroll' }
export type Action = Command['action']
export type Cue = 'bow' | 'listen' | 'take' | 'return'
export const durations = { bow: 3, listen: 2.85, take: 2.25, return: 2.25 }
export const speed = 1.06
export const stanceLength = 0.418
export const tau = 2 * Math.PI
const patrol: Point[] = [
  { x: 0.17, z: -2.8 },
  { x: 0.88, z: -6.05 },
  { x: hall.arch.x, z: -9.25 },
  { x: 0.07, z: -4.23 },
  hall.start,
]
const contact = 0.54
type Weights = {
  bow: number
  hands: number
  glance: number
  eyes: number
  reach: number
  hold: number
  lift: number
  withdraw: number
}

// Renderer-independent control surface. click, keyboard and programmatic requests
// enter the same state machine. Only the midpoint of an exchange changes possession.
export class Actor {
  x: number = hall.start.x
  z: number = hall.start.z
  yaw = 0.48
  targetYaw = this.yaw
  time = 0
  action: Action = 'idle'
  path: Point[] = []
  motion = 0
  composure = 1
  stride = 0
  turn = 0
  carrying = false
  cue: Cue | null = null
  progress = 0
  private start = 0
  private leg = 0
  private manual = false
  private faceThen: Cue | null = null
  private isStroll = false
  private resumeYaw: number | null = null
  private interrupted: Weights | null = null
  private releasedAt = 0
  get state() {
    return {
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      action: this.action,
      carrying: this.carrying,
      phase:
        this.cue ??
        (this.path.length || this.manual
          ? 'walking'
          : this.faceThen || this.resumeYaw !== null || this.action === 'face'
            ? 'turning'
            : this.action),
      destination: this.path.length ? { ...this.path.at(-1)! } : null,
      time: this.time,
    }
  }

  private clear() {
    if (this.cue) {
      this.interrupted = this.pose()
      this.releasedAt = this.time
    }
    this.cue = null
    this.faceThen = null
    this.progress = 0
    this.path = []
    this.isStroll = false
    this.action = 'idle'
    this.manual = false
    this.targetYaw = this.yaw
    this.resumeYaw = null
  }
  cancel() {
    this.clear()
  }
  private beginCue(cue: Cue) {
    this.cue = cue
    this.start = this.time
    this.progress = 0
    this.action = cue
  }
  command(cmd: Command): boolean {
    if (
      !cmd ||
      !['walk', 'face', 'listen', 'bow', 'take', 'return', 'idle', 'stroll'].includes(cmd.action)
    )
      return false
    if ((cmd.action === 'take' && this.carrying) || (cmd.action === 'return' && !this.carrying))
      return false
    if (cmd.action === 'face' && !Number.isFinite(cmd.yaw)) return false
    if (cmd.action === 'walk' && (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.z))) return false
    const dest =
      cmd.action === 'walk'
        ? { x: cmd.x, z: cmd.z }
        : cmd.action === 'take' || cmd.action === 'return'
          ? atStand
          : cmd.action === 'stroll'
            ? patrol[0]
            : null
    const path = dest ? route(this, dest) : []
    if (!path) return false
    this.clear()
    this.action = cmd.action
    this.path = path
    if (cmd.action === 'face') this.targetYaw = angle(cmd.yaw)
    if (cmd.action === 'listen' || cmd.action === 'bow') this.beginCue(cmd.action)
    if (cmd.action === 'stroll') {
      this.isStroll = true
      this.leg = 0
    }
    if (cmd.action === 'take' || cmd.action === 'return') this.faceThen = cmd.action
    return true
  }

  // Take local input as a unit ground direction, sliding along solid edges.
  tick(dt: number, dir?: Point) {
    this.time += dt
    if (this.time - this.releasedAt >= 0.24) this.interrupted = null
    if (dir && Math.hypot(dir.x, dir.z) > 0.001) {
      if (!this.manual) {
        this.clear()
        this.manual = true
        this.action = 'walk'
      }
      this.targetYaw = Math.atan2(dir.x, dir.z)
    } else if (this.manual) this.clear()
    const dest = this.path[0]
    const dist = dest ? distance(this, dest) : 0
    if (dest && dist > 1e-6) this.targetYaw = Math.atan2(dest.x - this.x, dest.z - this.z)
    if (!dest && this.faceThen) this.targetYaw = Math.PI
    if (!dest && this.resumeYaw !== null) this.targetYaw = this.resumeYaw
    const diff = angle(this.targetYaw - this.yaw)
    const maxTurn = 4.05 * dt
    const step = clamp(diff, -maxTurn, maxTurn)
    this.yaw = angle(this.yaw + step)
    this.turn += (step / Math.max(dt, 1e-5) - this.turn) * (1 - Math.exp(-14 * dt))
    const ready = Math.abs(diff) < 0.43
    const moving = !!dest || this.manual
    if (moving && ready) {
      const dx = dest ? dest.x - this.x : dir!.x,
        dz = dest ? dest.z - this.z : dir!.z
      const unit = dest ? dist : Math.hypot(dx, dz)
      const rate = dest && this.path.length === 1 ? Math.min(1, 0.31 + dist * 2) : 1
      const len = Math.min(unit, dt * speed * rate * (0.62 + 0.38 * this.motion))
      let x = this.x + (len * dx) / (unit || 1),
        z = this.z + (len * dz) / (unit || 1)
      if (this.manual && !clearPath(this, { x, z })) {
        if (clearPath(this, { x, z: this.z })) z = this.z
        else if (clearPath(this, { x: this.x, z })) x = this.x
        else {
          x = this.x
          z = this.z
        }
      }
      const travel = Math.hypot(this.x - x, this.z - z)
      this.stride = (this.stride + (travel * Math.PI) / stanceLength) % tau
      this.x = x
      this.z = z
      if (dest && dist - len < 1e-6) {
        this.path.shift()
        if (!this.path.length && this.isStroll) {
          this.leg = (this.leg + 1) % patrol.length
          this.path = route(this, patrol[this.leg]) ?? []
        } else if (!this.path.length && !this.faceThen) this.action = 'idle'
      }
      this.motion += ((travel > 1e-8 ? rate : 0) - this.motion) * (1 - Math.exp(-16 * dt))
    } else this.motion *= Math.exp(-13 * dt)
    if (!moving && this.faceThen && Math.abs(diff) < 0.025 && this.motion < 0.05) {
      this.beginCue(this.faceThen)
      this.faceThen = null
    }
    if (!moving && this.action === 'face' && Math.abs(diff) < 0.02) this.action = 'idle'
    if (this.cue) {
      this.progress = clamp((this.time - this.start) / durations[this.cue])
      const transfer = this.cue === 'take' || this.cue === 'return'
      if (transfer && this.progress >= contact) this.carrying = this.cue === 'take'
      if (this.progress >= 1) {
        this.cue = null
        this.action = 'idle'
        this.progress = 0
        if (transfer) this.resumeYaw = 0.24
      }
    }
    if (!moving && this.resumeYaw !== null && Math.abs(angle(this.yaw - this.resumeYaw)) < 0.02)
      this.resumeYaw = null
    const atRest =
      !this.carrying && !moving && !this.faceThen && this.cue !== 'take' && this.cue !== 'return'
    this.composure = clamp(this.composure + dt * (atRest ? 1.19 : -1.85))
  }

  // Continuous pose weights. The hand contacts the cord before the transfer.
  headTurn(t = this.time, p = this.pose()) {
    const drift = Math.sin(t * 0.73) * 0.43 + Math.sin(t * 0.394 + 0.7) * 0.57
    const rest = ease(this.composure) * (1 - p.bow) * (1 - p.glance)
    const aside = rest * (0.286 + 0.056 * Math.cos(0.46 * t))
    const yaw =
      0.17 * clamp(this.turn / 4, -1, 1) -
      0.755 * p.glance +
      0.078 * drift -
      0.125 * p.reach -
      aside
    return { drift, rest, aside, yaw }
  }
  pose(): Weights {
    const t = this.progress,
      wave = (a: number, b: number, c: number, d: number) =>
        ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)))
    const weights = {
      bow: this.cue === 'bow' ? wave(0.075, 0.405, 0.555, 0.945) : 0,
      hands: Math.max(ease(this.composure), this.cue === 'bow' ? wave(0, 0.265, 0.722, 1) : 0),
      glance: this.cue === 'listen' ? wave(0.045, 0.25, 0.645, 1) : 0,
      eyes: this.cue === 'listen' ? wave(0, 0.08, 0.6, 0.88) : 0,
      reach: this.cue === 'take' || this.cue === 'return' ? wave(0.01, 0.45, 0.59, 0.97) : 0,
      // Lift the loop over the end of the horizontal peg before drawing it
      // toward the body. Reverse the path to place the loop back on the peg.
      lift:
        this.cue === 'take'
          ? wave(0.54, 0.614, 0.68, 0.91)
          : this.cue === 'return'
            ? wave(0.13, 0.32, 0.39, 0.51)
            : 0,
      withdraw:
        this.cue === 'take'
          ? wave(0.59, 0.68, 0.74, 0.94)
          : this.cue === 'return'
            ? wave(0.08, 0.26, 0.32, 0.428)
            : 0,
      hold:
        this.cue === 'take'
          ? ease((t - 0.44) / 0.095)
          : this.cue === 'return'
            ? 1 - ease((t - 0.54) / 0.09)
            : Number(this.carrying),
    }
    if (this.interrupted) {
      const k = ease((this.time - this.releasedAt) / 0.24)
      for (const key of Object.keys(weights) as (keyof Weights)[])
        weights[key] = mix(this.interrupted[key], weights[key], k)
    }
    return weights
  }
}
