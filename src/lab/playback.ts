import { start, type Study } from '../content/physical.ts'
import { anatomyStudy } from '../content/anatomy.ts'
import { adult } from '../physical/human/body.ts'
import { labStudies, controllers } from '../content/balance.ts'
import { baseRate, hz, totalMass } from '../physical/schema.ts'
import { PhysicalWorld, version, type Tape } from '../physical/world.ts'
import type { Push } from '../physical/forces.ts'
import { Senses, timing, type History, type Camera } from '../physical/senses.ts'
import { target, type Input } from '../physical/operator.ts'
import type { Request } from '../physical/skills.ts'
import type { Projections } from '../perception/projection.ts'

export const catalogue = [anatomyStudy, ...labStudies]

type Edit = { tick: number } & (
  | { cancel: number }
  | { actor: number; at: number; order: Request; pixel?: Input }
  | { push: Push }
  | { cancelPush: number }
  | { takeOver: number }
)
export const rates = [240, 480, 720, 960, 1440, 1920]
export type Settings = {
  adult?: boolean
  freeStart?: boolean
  balance?: (typeof controllers)[number]
  senseDelay?: number
  fingers?: boolean
  eyes?: boolean
  tighten?: boolean
  mass?: number
  material?: number
  grip?: number
  friction?: number
  scale?: number
  rate?: number
  refine?: boolean
  stepRule?: 'speed' | 'force'
  noSlip?: boolean
}
export type Archive = {
  format: string
  engine: string
  clock: typeof timing
  study: string
  settings: Settings
  initial: Tape
  edits: Edit[]
  current: Tape
  history: History
}
type Checkpoint = { world: Tape; history: History; cursor: number }
export type Vision = {
  arrange(w: PhysicalWorld): void
  capture: Camera
  clear(): void
  depth: Pick<Projections, 'at'>
}
const format = 'palace-body/2'
function bounded(value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) throw Error('Invalid study setting')
  return value
}
// Read only recognised overrides from files. Never compile a
// downloaded model, accept XML, or trust an arbitrary integration buffer.
export function configure(original: Study, settings: Settings): Study {
  const s = structuredClone(original),
    f = s.fixture
  const load = f.objects?.[0]
  if (settings.adult !== undefined && typeof settings.adult !== 'boolean')
    throw Error('Invalid body setting')
  if (settings.adult) {
    f.people = f.people.map((p) => {
      const { x, z, elevation, scale, yaw, fabric, senseDelay } = p
      return adult({ x, z, elevation, scale, yaw, fabric, senseDelay })
    })
    s.commands = []
    s.disturbances = []
    s.duration = 0
    s.note = 'Direct joints · Original room geometry · No scripted actions'
  }
  if (settings.balance !== undefined) {
    if (!controllers.includes(settings.balance)) throw Error('Unknown balance mode')
    for (const p of f.people) p.balance = settings.balance
  }
  for (const key of ['fingers', 'eyes', 'tighten'] as const) {
    const value = settings[key]
    if (value === undefined) continue
    if (typeof value !== 'boolean') throw Error('Invalid anatomy setting')
    for (const p of f.people) p[key] = value
  }
  if (settings.senseDelay !== undefined) {
    const value = bounded(settings.senseDelay, 0, 12)
    if (!Number.isSafeInteger(value)) throw Error('Invalid body delay')
    for (const p of f.people) p.senseDelay = value
  }
  if (load && !load.fixed) {
    const factor =
      settings.mass !== undefined ? bounded(settings.mass, 0.01, 40) / totalMass(load) : 1
    for (const part of [load, ...(load.pieces ?? [])]) {
      if (factor !== 1) part.kg = (part.kg ?? 1) * factor
      if (settings.material !== undefined) part.mu = bounded(settings.material, 0, 2)
    }
  }
  if (settings.grip !== undefined)
    for (const c of s.commands)
      if (c.kind === 'grip' && c.actor === 0) c.strength = bounded(settings.grip, 0, 1)
  if (settings.scale !== undefined) f.people[0].scale = bounded(settings.scale, 0.85, 1.12)
  if (settings.friction !== undefined) f.floorMu = bounded(settings.friction, 0, 2)
  if (settings.rate !== undefined) {
    if (!rates.includes(settings.rate)) throw Error('Unknown physics rate')
    f.substeps = settings.rate / hz
  }
  if (settings.refine !== undefined) {
    if (typeof settings.refine !== 'boolean') throw Error('Unknown refinement setting')
    f.refine = settings.refine
  }
  if (settings.stepRule === 'speed') f.stepRule = 'speed'
  else if (settings.stepRule !== undefined && settings.stepRule !== 'force')
    throw Error('Unknown step rule')
  if (settings.noSlip !== undefined) {
    if (typeof settings.noSlip !== 'boolean') throw Error('Unknown friction setting')
    if (settings.noSlip) delete f.noSlip
    else f.noSlip = false
  }
  if (settings.freeStart !== undefined) {
    if (typeof settings.freeStart !== 'boolean') throw Error('Invalid free play setting')
    if (settings.freeStart) {
      s.commands = []
      s.disturbances = []
      s.note =
        'Free play. The starting geometry, gravity and body controllers are active. No movement or push is scheduled.'
      s.duration = 0
    }
  }
  return s
}
export class Playback {
  readonly study: Study
  readonly settings: Settings
  readonly initial: Tape
  readonly edits: Edit[] = []
  readonly vision?: Vision
  w: PhysicalWorld
  senses: Senses
  private cache = new Map<number, Checkpoint>()
  private cursor = 0
  solverTime = 0
  constructor(original: Study, settings: Settings = {}, vision?: Vision, edits: Edit[] = []) {
    this.settings = structuredClone(settings)
    this.settings.stepRule ??= original.fixture.stepRule ?? 'force'
    this.settings.noSlip ??= original.fixture.noSlip ?? true
    if (original.fixture.substeps === undefined) this.settings.rate ??= baseRate
    this.study = configure(original, this.settings)
    this.w = start(this.study)
    this.initial = this.w.save()
    this.vision = vision
    this.vision?.arrange(this.w)
    this.senses = new Senses(this.w, undefined, vision?.capture)
    try {
      this.edits.push(...structuredClone(edits))
      this.apply()
    } catch (e) {
      this.free()
      throw e
    }
  }
  private apply() {
    while (this.edits[this.cursor]?.tick === this.w.tick) {
      const edit = this.edits[this.cursor++]
      const ok =
        'takeOver' in edit
          ? this.stopQueue(edit.takeOver)
          : 'push' in edit
            ? this.applyPush(edit.push)
            : 'cancelPush' in edit
              ? this.w.cancelLoad(edit.cancelPush)
              : 'cancel' in edit
                ? this.w.cancel(edit.cancel)
                : this.w.request(edit.actor, edit.order, edit.at)
      if (!ok) throw Error('Invalid recorded edit at ' + this.w.tick)
    }
  }
  // A push or a command near the end can extend a demonstration. Rebuild
  // that playback range from its recorded inputs on load, seek and branch.
  get duration() {
    let end = this.study.duration
    if (!end || this.edits.some((e) => 'takeOver' in e)) return 0
    for (const e of this.edits) {
      if ('order' in e) end = Math.max(end, e.at + e.order.duration)
      if ('push' in e) end = Math.max(end, e.tick + e.push.duration + 2 * hz)
    }
    return end
  }
  private branch(edit: Edit) {
    this.edits.length = this.cursor
    this.edits.push(edit)
    this.cursor++
    for (const tick of this.cache.keys()) if (tick >= this.w.tick) this.cache.delete(tick)
  }
  // Keep the current hold, velocity, feedback queues, other participants
  // and scheduled external disturbances. A command starting at this tick
  // has not yet had a chance to exert force.
  private stopQueue(actor: number) {
    if (!Number.isSafeInteger(actor) || !this.w.rigs[actor]) return false
    this.w.commands.forEach((c, i) => {
      if (c.actor === actor && c.at >= this.w.tick && c.cancelled === undefined) this.w.cancel(i)
    })
    return true
  }
  takeOver(actor: number) {
    if (!this.stopQueue(actor)) return false
    this.branch({ tick: this.w.tick, takeOver: actor })
    return true
  }
  send(actor: number, input: Input, delay = 0) {
    const order =
      input.kind === 'pixel'
        ? target(this.w, actor, input, this.vision?.depth)
        : structuredClone(input)
    const tick = this.w.tick,
      at = tick + delay
    if (!order) {
      this.w.gaps.push('tick ' + tick + ' · missing exposure or surface')
      return false
    }
    if (!this.w.request(actor, order, at)) return false
    this.branch({
      tick,
      actor,
      order,
      at,
      ...(input.kind === 'pixel' ? { pixel: structuredClone(input) } : {}),
    })
    return true
  }
  cancel(index: number) {
    if (!this.w.cancel(index)) return false
    this.branch({ tick: this.w.tick, cancel: index })
    return true
  }
  private applyPush(push: Push) {
    const { body, force, point, duration } = push
    if (
      !point ||
      !Array.isArray(point) ||
      !Array.isArray(force) ||
      point.length !== 3 ||
      force.length !== 3 ||
      Math.hypot(...force) > 1000.000001 ||
      duration > 60
    )
      return false
    const { model: m, bodies } = this.w
    const id = bodies.get(body)
    if (id === undefined) return false
    let inside = false
    const c = m.geom_pos
    for (let g = m.body_geomadr[id]; g < m.body_geomadr[id] + m.body_geomnum[id]; g++) {
      if (
        Math.hypot(point[0] - c[3 * g], point[1] - c[3 * g + 1], point[2] - c[3 * g + 2]) <=
        m.geom_rbound[g] + 1e-7
      )
        inside = true
    }
    if (!inside) return false
    try {
      this.w.disturb(body, force, duration, this.w.tick, point)
      return true
    } catch {
      return false
    }
  }
  push(input: Push) {
    if (!this.applyPush(input)) return false
    this.branch({ tick: this.w.tick, push: structuredClone(input) })
    return true
  }
  cancelPush(index: number) {
    if (!this.w.loads[index]?.point || !this.w.cancelLoad(index)) return false
    this.branch({ tick: this.w.tick, cancelPush: index })
    return true
  }
  private snapshot() {
    this.cache.set(this.w.tick, {
      world: this.w.save(),
      history: this.senses.save(),
      cursor: this.cursor,
    })
    if (this.cache.size > 15) this.cache.delete(this.cache.keys().next().value!)
  }
  advance(n = 1, paintFrom = 0) {
    if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid tick count')
    for (let k = 0; k < n; k++) {
      const now = performance.now()
      this.w.step()
      this.solverTime += performance.now() - now
      this.senses.sample(this.w, this.w.tick >= paintFrom ? this.vision?.capture : undefined)
      this.apply()
      if (this.w.tick % hz === 0) this.snapshot()
    }
  }
  seek(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < 0) throw Error('Invalid tick')
    if (tick === this.w.tick) return
    // Re-expose the last delivered frame and the not-yet-delivered one.
    // Seeking never advances an observer from a future image or depth map.
    const from = Math.max(0, tick - timing.eye.period - timing.eye.delay)
    const key = Math.max(0, ...[...this.cache.keys()].filter((t) => t < from))
    const snapshot = this.cache.get(key)
    this.vision?.clear()
    const next = new PhysicalWorld(this.study.fixture, snapshot?.world ?? this.initial)
    this.w.free()
    this.w = next
    this.cursor = snapshot?.cursor ?? 0
    this.senses = new Senses(next, snapshot?.history, from === 0 ? this.vision?.capture : undefined)
    this.apply()
    this.advance(tick - this.w.tick, from)
  }
  archive(): Archive {
    return {
      format,
      engine: version,
      clock: timing,
      study: this.study.fixture.name,
      settings: this.settings,
      initial: this.initial,
      edits: structuredClone(this.edits),
      current: this.w.save(),
      history: this.senses.save(),
    }
  }
  free() {
    this.w.free()
  }
}
export function open(a: Archive, vision?: Vision) {
  const original = catalogue.find((s) => s.fixture.name === a.study)
  if (
    !original ||
    a.format !== format ||
    a.engine !== version ||
    JSON.stringify(a.clock) !== JSON.stringify(timing)
  )
    throw Error('Different scene, sensor clock or engine')
  const tick = a.current.tick
  if (
    !Number.isSafeInteger(tick) ||
    tick < 0 ||
    tick > hz * 60 * 60 ||
    !Array.isArray(a.edits) ||
    a.edits.length > 10000 ||
    a.edits.some(
      (c, i) =>
        !Number.isSafeInteger(c.tick) ||
        c.tick < 0 ||
        c.tick > hz * 60 * 60 ||
        (i && a.edits[i - 1].tick > c.tick),
    )
  )
    throw Error('Invalid recording')
  // Verify the numeric replay before replacing the live scene or eye caches.
  // Older lab files left the default rate implicit in the initial tick.
  // Recover it before checking the factory fixture against the archive.
  const settings = { ...a.settings }
  const initial = a.initial
  if (settings.rate === undefined && initial.fixture.substeps === undefined)
    settings.rate = initial.substeps * hz
  const previous = settings.stepRule === undefined
  if (previous) settings.stepRule = 'speed'
  const regularized = settings.noSlip === undefined
  if (regularized) settings.noSlip = false
  const check = new Playback(original, settings, undefined, a.edits)
  try {
    const expected = {
      ...initial,
      fixture: {
        ...initial.fixture,
        substeps: initial.fixture.substeps ?? initial.substeps,
        ...(previous ? { stepRule: 'speed' } : {}),
        ...(regularized ? { noSlip: false } : {}),
      },
    }
    if (JSON.stringify(check.initial) !== JSON.stringify(expected))
      throw Error('Initial conditions changed')
    check.seek(tick)
    if (JSON.stringify(check.w.save().state) !== JSON.stringify(a.current.state))
      throw Error('The physical replay diverged')
    const last = a.edits.at(-1)
    if (last && last.tick > tick) check.advance(last.tick - tick)
  } finally {
    check.free()
  }
  const play = new Playback(original, settings, vision, a.edits)
  play.seek(tick)
  return play
}
