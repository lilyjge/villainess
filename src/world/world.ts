import { clamp, distance, type Point } from '../core/plan.ts'
import { atRestOnFoot, pivots, rolling, stride, walkingLimits } from '../core/walking.ts'
import { advanceInertia, atEquilibrium, validInertia } from './inertia.ts'
import { advanceGait, durations } from '../core/gait.ts'
import {
  bearingTo,
  blocksStep,
  blockedByPanel,
  held,
  navigationFor,
  resting,
  spaceFree,
  validRail,
} from './geometry.ts'
import { startWriting, unfinished, validLine, validMedium, validWriting, write } from './writing.ts'
import { atEase, validWork, exert, comfort } from './effort.ts'
import { feetReady, standing, stepFeet, validFeet } from './footing.ts'
import { validAlignment } from './alongside.ts'
import { guidedStep, validGap } from './follow.ts'
import { atRest, followGaze, validAim } from './eye-head.ts'
import { carryThrough, turnLead } from './carriage.ts'
import { adjustReach, validCorrection } from './correction.ts'
import { advanceBrace, recoil, validBrace } from './brace.ts'
import { beforeMotion } from './surfaces.ts'
import { advanceRigid, validRigid, validRest } from './rigid.ts'
import { drive, driving, validDrive, validStroke } from './stroke.ts'
import { validChange } from './change.ts'
import { advanceHands, validHands } from './cargo.ts'
import { supports } from './loads.ts'
import { moveSlide, movePanel } from './slide.ts'
import { headEnd, validHead, type HeadRequest } from './head.ts'
import { transition, validDisplay, finishFace, type Expression } from './expression.ts'
import { findSeat, seatClear, validSupport } from './seat.ts'
import { adjust, extendLean, prepareBend, recover, validBend } from './bend.ts'
import { seatTicks, torso } from './posture.ts'
import {
  aroundContact,
  validEncounters,
  anticipate,
  stalled,
  sidestep,
  faceTraffic,
  yielding,
} from './passing.ts'
import { changeHands, startChange, contact, indicate, moveLid, touch } from './contact.ts'
import { prepare, remainder, type Move, type Order, type Queued } from './sequence.ts'
import { canStart, validTiming } from './turns.ts'
import { validEar } from './masking.ts'
import {
  articulate,
  listenTogether,
  notice,
  startle,
  hear,
  orient,
  speechTicks,
  validGlance,
} from './acoustics.ts'
import { scaleOf, validScale } from '../core/body.ts'
import { contactTick, exchangeTicks, handTicks, hz, slideLimit } from './types.ts'
import type {
  Body,
  Command,
  Emit,
  Event,
  Failure,
  Gaze,
  Manipulation,
  Setup,
  State,
  Touch,
  Voice,
  XYZ,
} from './types.ts'

export type Ticket = { life: number; actor: string; revision: number }
export type Save = { state: State; events: Event[] }

const validPoint = (p: { x: number; z: number }) =>
  !!p && Number.isFinite(p.x) && Number.isFinite(p.z)
const rgb = (value: number) => Number.isInteger(value) && value >= 0 && value <= 0xffffff
function validate(cmd: Command) {
  if (!cmd || typeof cmd !== 'object') return false
  if ('ticks' in cmd && (!Number.isSafeInteger(cmd.ticks) || cmd.ticks <= 0)) return false
  if ('hand' in cmd && !['left', 'right'].includes(cmd.hand)) return false
  if (
    'holdTicks' in cmd &&
    (cmd.action !== 'offer' ||
      cmd.holdTicks === undefined ||
      !Number.isSafeInteger(cmd.holdTicks) ||
      cmd.holdTicks < 1 ||
      cmd.holdTicks > 18 * hz)
  )
    return false
  switch (cmd.action) {
    case 'release':
    case 'strike':
      return validDrive(cmd)
    case 'switch':
      return !!cmd.hand
    case 'stand':
      return true
    case 'sit':
      return validPoint(cmd.at) && Number.isFinite(cmd.at.y)
    case 'walk':
      return (
        validPoint(cmd.to) &&
        (cmd.holdYaw === undefined ||
          (Number.isFinite(cmd.holdYaw) &&
            cmd.trail?.length === 0 &&
            cmd.facing === undefined &&
            cmd.pitch === undefined &&
            cmd.follow === undefined &&
            !cmd.allowNear)) &&
        (cmd.alongside === undefined || (cmd.alongside === true && cmd.follow !== undefined)) &&
        (cmd.follow === undefined ||
          (validGap(cmd.follow) &&
            cmd.trail?.length === 0 &&
            cmd.facing === undefined &&
            cmd.pitch === undefined &&
            !cmd.allowNear)) &&
        (cmd.trail === undefined ||
          (Array.isArray(cmd.trail) && cmd.trail.length <= 1080 && cmd.trail.every(validPoint))) &&
        (cmd.allowNear === undefined || typeof cmd.allowNear === 'boolean') &&
        [cmd.facing, cmd.pitch].every((n) => n === undefined || Number.isFinite(n))
      )
    case 'turn':
      return Number.isFinite(cmd.yaw)
    case 'look':
      return !!cmd.gaze && Number.isFinite(cmd.gaze.yaw) && Number.isFinite(cmd.gaze.pitch)
    case 'point':
      return (
        !!cmd.ticks &&
        !!cmd.hand &&
        (cmd.toward === undefined || (validPoint(cmd.toward) && Number.isFinite(cmd.toward.y)))
      )
    case 'bow':
      return typeof cmd.lowerEyes === 'boolean'
    case 'wait':
      return !!cmd.ticks
    case 'unsupported':
      return typeof cmd.capability === 'string'
    case 'speak':
      return !!cmd.ticks && validVoice(cmd.voice)
    case 'write':
      return !!cmd.hand && validPoint(cmd.at) && Number.isFinite(cmd.at.y) && validLine(cmd)
    case 'slide':
      return (
        !!cmd.hand &&
        validPoint(cmd.at) &&
        Number.isFinite(cmd.at.y) &&
        validPoint(cmd.delta) &&
        Math.hypot(cmd.delta.x, cmd.delta.z) > 0 &&
        Math.hypot(cmd.delta.x, cmd.delta.z) <= slideLimit + 1e-9
      )
    case 'reach':
    case 'place':
    case 'open':
    case 'close':
    case 'offer':
    case 'accept':
      return !!cmd.hand && validPoint(cmd.at) && Number.isFinite(cmd.at.y)
    default:
      return false
  }
}
function validVoice(voice: Voice) {
  return (
    !!voice &&
    typeof voice.text === 'string' &&
    ['whisper', 'normal', 'call'].includes(voice.volume)
  )
}

function initial(data: Setup, life: number): State {
  const { people, ...room } = structuredClone(data)
  const bodies = people.map((p) => ({
    gaze: { yaw: 0, pitch: 0 },
    reach: 0.68 * scaleOf(p),
    span: 0.085 * scaleOf(p),
    lift: 3,
    voice: '',
    fabric: 0xffffff,
    ...p,
    ...(room.eyeHead ? { neck: atRest(p) } : {}),
    ...(room.interoception ? { work: atEase() } : {}),
    ...(room.planted ? { feet: standing(p) } : {}),
    ...(room.momentum ? { velocity: atRestOnFoot() } : {}),
    ...(room.pivots ? { spin: 0 } : {}),
    ...(room.inertia ? { inertia: atEquilibrium() } : {}),
    ...(room.balanced ? { carriage: { release: 0, swing: 0 } } : {}),
    revision: 0,
    stride: 0,
    motion: 0,
    turn: 0,
    queue: [],
    active: null,
    paused: null,
    last: null,
    cold: 0,
  }))
  return { ...room, people: bodies, tick: 0, life }
}

export class World {
  readonly state: State
  readonly events: Event[]
  private readonly nav: ReturnType<typeof navigationFor>
  constructor(source: Setup | Save, life = 1) {
    const saved =
      'state' in source ? structuredClone(source) : { state: initial(source, life), events: [] }
    this.state = saved.state
    this.events = saved.events
    this.nav = navigationFor(this.state)
    this.check()
  }
  save(): Save {
    return structuredClone({ state: this.state, events: this.events })
  }
  body(id: string) {
    const body = this.state.people.find((p) => p.id === id)
    if (!body) throw new Error('Unknown actor')
    return body
  }
  private check() {
    const s = this.state
    if (s.passing !== undefined && typeof s.passing !== 'boolean' && !yielding(s))
      throw Error('Invalid passing mode')
    const ids = new Set<string>()
    for (const p of s.people) {
      if (
        typeof p.id !== 'string' ||
        !p.id.trim() ||
        typeof p.voice !== 'string' ||
        !rgb(p.fabric) ||
        (p.bodyScale !== undefined && !validScale(p.bodyScale)) ||
        ![p.reach, p.span, p.lift].every((x) => Number.isFinite(x) && x > 0) ||
        ![p.gaze.pitch, p.gaze.yaw].every(Number.isFinite)
      )
        throw new Error('Invalid body properties')
      if (
        p.carriage !== undefined &&
        (!p.carriage ||
          !Number.isFinite(p.carriage.release) ||
          p.carriage.release < 0 ||
          p.carriage.release > 1 ||
          !Number.isFinite(p.carriage.swing) ||
          Math.abs(p.carriage.swing) > 1.01)
      )
        throw Error('Invalid arm motion')
      for (const step of [p.active?.command, ...p.queue, ...(p.paused?.remaining ?? [])]) {
        if (step?.action === 'walk' && ('follow' in step || 'alongside' in step) && !validate(step))
          throw Error('Invalid following distance')
        if (step?.action === 'walk' && ('holdYaw' in step || 'holdFacing' in step)) {
          const direct = prepare(p, step)
          if (!direct || !validate(direct)) throw Error('Invalid direct step')
        }
      }
      if (
        p.active?.alignment !== undefined &&
        (p.active.command.action !== 'walk' ||
          !p.active.command.alongside ||
          !validAlignment(p.active.alignment))
      )
        throw Error('Invalid walking alignment')
      if (!validEncounters(p.active?.encounters)) throw Error('Invalid contact regions')
      const { progress, laneUntil, aside } = p.active ?? {}
      if (
        (progress !== undefined &&
          (!progress ||
            !Number.isSafeInteger(progress.tick) ||
            progress.tick < 0 ||
            progress.tick > s.tick ||
            !Number.isFinite(progress.remaining) ||
            progress.remaining < 0)) ||
        (laneUntil !== undefined &&
          (!Number.isSafeInteger(laneUntil) || laneUntil < 0 || laneUntil > s.tick + hz * 8)) ||
        (aside !== undefined &&
          (!aside ||
            laneUntil === undefined ||
            !validPoint(aside.at) ||
            !Number.isFinite(aside.yaw)))
      )
        throw Error('Invalid movement through a crowd')
      if (
        s.momentum
          ? s.momentum !== true ||
            !p.velocity ||
            !validPoint(p.velocity) ||
            Math.hypot(p.velocity.x, p.velocity.z) > walkingLimits.fast + 1e-6 ||
            (!!p.support && rolling(p))
          : p.velocity !== undefined
      )
        throw Error('Invalid ground velocity')
      if (
        s.pivots
          ? s.pivots !== true ||
            !s.momentum ||
            p.spin === undefined ||
            !Number.isFinite(p.spin) ||
            Math.abs(p.spin) > pivots.free.rate + 1e-6
          : p.spin !== undefined
      )
        throw Error('Invalid turning velocity')
      if (
        s.inertia
          ? s.inertia !== true || !s.pivots || !p.inertia || !validInertia(p.inertia)
          : p.inertia !== undefined
      )
        throw Error('Invalid body inertia')
      if (s.eyeHead ? s.eyeHead !== true || !validAim(p) : p.neck !== undefined)
        throw Error('Invalid head aim')
      if (s.interoception ? s.interoception !== true || !validWork(p.work) : p.work !== undefined)
        throw Error('Invalid physical effort')
      if (!!p.feet !== !!s.planted || !validFeet(p) || (p.support && !feetReady(p)))
        throw Error('Invalid footing')
      if (!validCorrection(p.active, s.tick) || p.recovery?.active.correction !== undefined)
        throw Error('Invalid reach correction')
      if (!validStroke(s, p)) throw Error('Invalid stroke')
      if (!validBend(s, p)) throw Error('Invalid low reach')
      if (p.brace !== undefined && (!s.avoidance || !validBrace(p.brace)))
        throw Error('Invalid protective movement')
      if (!validGlance(p, s)) throw Error('Invalid glance')
      const tracking = p.fixation?.motion
      if (
        tracking &&
        (!Number.isSafeInteger(tracking.tick) ||
          tracking.tick > s.tick ||
          (tracking.walking !== undefined && tracking.walking !== true) ||
          p.fixation!.until - tracking.tick > 10 ||
          !tracking.velocity ||
          !validPoint(tracking.velocity) ||
          !Number.isFinite(tracking.velocity.y))
      )
        throw Error('Invalid pursuit')
      if (
        p.ear !== undefined &&
        (!s.competingSpeech ||
          !validEar(p.ear, s.tick, (id) => id !== p.id && s.people.some((b) => b.id === id)))
      )
        throw Error('Invalid listening state')
      if (
        !validWriting(p, s.tick) ||
        (p.active?.command.action === 'write' && !validate(p.active.command))
      )
        throw Error('Invalid writing state')
      if (!validTiming(p, s.tick, s.turnTaking)) throw Error('Invalid speech preparation')
      if (!validSupport(s, p)) throw Error('Invalid body support')
      if (p.head !== undefined && !validHead(p.head, s.tick)) throw Error('Invalid head movement')
      if (p.expression !== undefined && !validDisplay(p.expression, s.tick))
        throw Error('Invalid facial movement')
      if (p.utterance) {
        const { volume, parts } = p.utterance
        if (
          !s.pacedSpeech ||
          !Array.isArray(parts) ||
          !parts.length ||
          parts.at(-1)!.tick !== p.speechUntil ||
          parts.some(
            ({ tick, text }, i) =>
              !Number.isSafeInteger(tick) ||
              tick <= (i ? parts[i - 1].tick : s.tick) ||
              !validVoice({ text, volume }),
          )
        )
          throw new Error('Invalid speech in progress')
      }
      if (ids.has(p.id) || !this.nav.walkable(p) || !Number.isFinite(p.yaw) || blocksStep(s, p, p))
        throw new Error('Invalid body placement or duplicate actor')
      ids.add(p.id)
    }
    if (
      (s.turnTaking !== undefined &&
        (typeof s.turnTaking !== 'boolean' ||
          (s.turnTaking && (!s.pacedSpeech || !s.competingSpeech)))) ||
      (s.loadDynamics !== undefined &&
        ((typeof s.loadDynamics !== 'boolean' && s.loadDynamics !== 'impacts') ||
          (s.loadDynamics && (!s.dynamics || !s.momentum || !s.carryLoads)))) ||
      (s.carryLoads !== undefined && typeof s.carryLoads !== 'boolean') ||
      (s.contactRoutes !== undefined && typeof s.contactRoutes !== 'boolean') ||
      (s.followHand !== undefined && typeof s.followHand !== 'boolean') ||
      (s.gatherSleeves !== undefined && typeof s.gatherSleeves !== 'boolean') ||
      (s.dynamics !== undefined && typeof s.dynamics !== 'boolean') ||
      (s.avoidance !== undefined && typeof s.avoidance !== 'boolean') ||
      (s.leanReach !== undefined && typeof s.leanReach !== 'boolean') ||
      (s.lowReach !== undefined && typeof s.lowReach !== 'boolean') ||
      !Number.isFinite(s.coldPerSecond ?? 0) ||
      (s.courtBounds && s.floor) ||
      (s.canopies !== undefined &&
        (!Array.isArray(s.canopies) ||
          s.canopies.length > 12 ||
          s.canopies.some(
            (c) => !c || !validPoint(c) || !Number.isFinite(c.yaw) || ![3, 5, 7].includes(c.bays),
          ))) ||
      s.panels.some(
        (p) =>
          !Number.isFinite(p.loss) ||
          p.loss < 0 ||
          !validRail(p) ||
          (p.open !== undefined && typeof p.open !== 'boolean'),
      )
    )
      throw new Error('Invalid room properties')
    for (const b of [...s.tables, ...s.cases, ...s.panels])
      if (!validPoint(b) || !Number.isFinite(b.y)) throw new Error('Invalid position')
    for (const b of [...s.tables, ...s.cases, ...s.panels, ...s.items])
      if (![b.width, b.height, b.depth].every((n) => Number.isFinite(n) && n > 0))
        throw new Error('Invalid size')
    for (const c of s.cases)
      if (
        !Number.isFinite(c.rim) ||
        !Number.isFinite(c.angle) ||
        c.rim <= 0 ||
        c.rim * 2 >= Math.min(c.width, c.depth) ||
        c.rim >= c.height ||
        c.angle < 0 ||
        c.angle > Math.PI / 2
      )
        throw new Error('Invalid case')
    // Free bodies can have micrometre contact overlap, and their rotated
    // boxes can overlap at empty corners. Check them with the solid shapes.
    const fixed = s.dynamics ? { ...s, items: s.items.filter((i) => !i.momentum) } : s
    for (const item of s.items) {
      if (!validRigid(s, item)) throw Error('Invalid rigid body')
      const l = item.location,
        b = resting(item)
      if (
        typeof item.id !== 'string' ||
        !item.id.trim() ||
        typeof item.label !== 'string' ||
        !rgb(item.color) ||
        !validMedium(item) ||
        (item.shape !== undefined &&
          (item.shape !== 'cylinder' ||
            item.depth !== item.width ||
            item.marks !== undefined ||
            item.bearingKg !== undefined)) ||
        (item.anchor && (!validPoint(item.anchor) || !Number.isFinite(item.anchor.y))) ||
        Object.hasOwn(l, 'owner') === Object.hasOwn(l, 'at') ||
        ('owner' in l && !['left', 'right'].includes(l.hand)) ||
        ids.has(item.id) ||
        !Number.isFinite(item.kg) ||
        (item.friction !== undefined && (!Number.isFinite(item.friction) || item.friction < 0)) ||
        (item.bearingKg !== undefined &&
          (!Number.isFinite(item.bearingKg) || item.bearingKg <= 0)) ||
        !Number.isFinite(item.grip) ||
        item.kg <= 0 ||
        item.grip <= 0 ||
        ('at' in l && 'loadOffset' in l) ||
        ('owner' in l &&
          l.loadOffset === undefined &&
          held(s, this.body(l.owner), l.hand) !== item) ||
        (b &&
          (!validPoint(b) ||
            !Number.isFinite(b.y) ||
            (!item.momentum && !spaceFree(fixed, b, item))))
      )
        throw new Error('Invalid item or location')
      ids.add(item.id)
    }
    if (s.dynamics && !validRest(s)) throw Error('Unsupported resting body')
    if (!supports(s) || !validHands(s)) throw new Error('Invalid item or location')
    if (s.people.some((p) => !validChange(s, p))) throw Error('Invalid change of hands')
  }
  private emit: Emit = (body, change) => {
    this.events.push({ tick: this.state.tick, actor: body.id, ...structuredClone(change) })
  }
  ticket(id: string): Ticket {
    return { actor: id, life: this.state.life, revision: this.body(id).revision }
  }
  reply(ticket: Ticket, ...steps: Command[]) {
    return (
      ticket.life === this.state.life &&
      this.body(ticket.actor).revision === ticket.revision &&
      this.enqueue(ticket.actor, ...steps)
    )
  }
  enqueue(id: string, ...steps: Command[]) {
    if (!steps.length || !steps.every(validate) || (!this.state.dynamics && steps.some(driving)))
      return false
    const p = this.body(id)
    for (const step of structuredClone(steps)) {
      if (step.action === 'offer' && this.state.timedOffers) step.holdTicks ??= 8 * hz
      p.queue.push(step)
    }
    p.revision++
    return true
  }
  sequence(id: string, steps: Move[]) {
    if (steps.length < 2 || steps.length > 3) return false
    const p = this.body(id)
    // Reject malformed requests atomically. Reachability, competing
    // hands, lids and obstructions are tested at the step itself.
    for (const step of steps) {
      if ('gap' in step) {
        if (
          !validPoint(step.toward) ||
          !Number.isFinite(step.toward.y) ||
          !Number.isFinite(step.gap) ||
          step.gap < 0.4 ||
          step.gap > 3 ||
          (step.facing !== undefined && !Number.isFinite(step.facing))
        )
          return false
      } else {
        const check = prepare(p, step)
        if (!check || !validate(check) || (!this.state.dynamics && driving(check))) return false
      }
    }
    const serial = ++p.revision
    structuredClone(steps).forEach((step, i) => {
      if (step.action === 'offer' && this.state.timedOffers) step.holdTicks ??= 8 * hz
      p.queue.push({ ...step, order: { id: serial, index: i + 1, total: steps.length } })
    })
    return true
  }
  private release(p: Body) {
    if (p.active) delete p.active.correction
    if (
      p.active &&
      (p.active.stroke || 'hand' in p.active.command || p.active.command.action === 'bow')
    )
      p.recovery = { tick: this.state.tick, active: p.active, ...(p.bend ? { bend: p.bend } : {}) }
    p.active = null
  }
  // Pause only the unfinished portion. An extended offer can still be resumed
  // until it has actually left the hand.
  interrupt(id: string, reason: string) {
    const p = this.body(id)
    if (p.paused || (!p.active && !p.queue.length)) return false
    const a = p.active
    const remaining = p.queue
    if (
      a &&
      (!a.committed ||
        a.hinge !== undefined ||
        a.panel !== undefined ||
        a.slide !== undefined ||
        a.writing !== undefined ||
        (a.command.action === 'offer' && held(this.state, p, a.command.hand)))
    ) {
      const c = a.command
      const restore = (command: Command) => remaining.unshift(remainder(a, command))
      if (c.action === 'wait') restore({ ...c, ticks: c.ticks - (this.state.tick - a.start) })
      else if (c.action === 'walk' && c.trail) restore({ ...c, trail: a.path.slice(0, -1) })
      else if (c.action === 'offer' && c.holdTicks !== undefined && a.committed) {
        const holdTicks = a.start + contactTick + c.holdTicks - this.state.tick
        if (holdTicks > 0) restore({ ...c, holdTicks })
      } else if (c.action === 'write' && a.writing) {
        const rest = unfinished(c, a.writing)
        if (rest) restore(rest)
      } else if (c.action === 'slide' && a.slide) {
        // Resume only the untravelled distance, aiming where contact stopped.
        const remainingRatio = 1 - a.slide.progress
        restore({
          ...c,
          at: a.contactAt ?? c.at,
          delta: { x: c.delta.x * remainingRatio, z: c.delta.z * remainingRatio },
        })
      } else if ('at' in c && a.contactAt) restore({ ...c, at: a.contactAt })
      else restore(c)
    }
    p.paused = { remaining, reason, last: p.last }
    p.queue = []
    this.release(p)
    p.revision++
    this.emit(p, { kind: 'pause' })
    return true
  }
  resume(id: string) {
    const p = this.body(id)
    if (!p.paused || p.active || p.queue.length) return false
    p.queue = p.paused.remaining
    p.paused = null
    p.revision++
    this.emit(p, { kind: 'resume' })
    return true
  }
  replaceEarlier(id: string, previous: number) {
    const body = this.body(id)
    body.queue.splice(0, previous)
    this.stopCurrent(id)
  }
  stopCurrent(id: string) {
    const p = this.body(id)
    if (!p.active) return
    this.release(p)
    p.revision++
    this.emit(p, { kind: 'cancel' })
  }
  cancel(id: string, keepPaused = false) {
    const p = this.body(id)
    delete p.fixation
    p.queue = []
    if (!keepPaused) p.paused = null
    this.release(p)
    p.revision++
    this.emit(p, { kind: 'cancel' })
  }
  // An intentional look can overlap a movement. The target is either a
  // body-relative direction or the first surface seen in a private frame.
  fixate(id: string, target: Gaze | XYZ, ticks = 75, velocity?: XYZ, walking = false) {
    if (!Number.isSafeInteger(ticks) || ticks <= 0) return false
    if (
      velocity &&
      (ticks > 10 || 'yaw' in target || !validPoint(velocity) || !Number.isFinite(velocity.y))
    )
      return false
    if (
      'yaw' in target
        ? !validate({ action: 'look', gaze: target })
        : !validPoint(target) || !Number.isFinite(target.y)
    )
      return false
    const p = this.body(id)
    delete p.glance
    p.fixation = { until: this.state.tick + ticks, target: structuredClone(target) }
    if (velocity) {
      p.fixation.motion = { tick: this.state.tick, velocity: { ...velocity } }
      if (walking) p.fixation.motion.walking = true
    }
    return true
  }
  aimHand(id: string, command: Manipulation) {
    if (!this.fixate(id, command.at, contactTick + 16)) return
    if (this.state.followHand && ['open', 'close', 'slide'].includes(command.action))
      this.body(id).fixation!.hand = command.hand
  }
  releaseGaze(id: string) {
    delete this.body(id).fixation
  }
  private look(p: Body, gaze: Gaze) {
    const yaw = clamp(gaze.yaw, -1.25, 1.25),
      pitch = clamp(gaze.pitch, -0.85, 1.35)
    const dx = yaw - p.gaze.yaw,
      dy = pitch - p.gaze.pitch
    const k = Math.min(1, 0.095 / (Math.hypot(dx, dy) || 0.095))
    p.gaze = { yaw: p.gaze.yaw + k * dx, pitch: p.gaze.pitch + k * dy }
    this.emit(p, { kind: 'gaze', gaze: p.gaze })
    return k === 1
  }
  gesture(id: string, head: HeadRequest) {
    const p = this.body(id)
    if (p.head || !head) return false
    const { axis, degrees, cycles } = head
    const motion = { axis, degrees, cycles, start: this.state.tick }
    if (!validHead(motion, this.state.tick)) return false
    p.head = motion
    this.emit(p, { kind: 'gesture', head: { axis, degrees, cycles } })
    return true
  }
  express(id: string, face: Expression) {
    const p = this.body(id)
    const next = transition(p.expression, this.state.tick, face)
    if (!next) return false
    p.expression = next
    this.emit(p, { kind: 'expression', face })
    return true
  }
  // A normal conversational reply can wait for an audible gap without
  // blocking the hands or feet. Direct speech and calls can interrupt.
  converse(id: string, voice: Voice): 'started' | 'waiting' | 'busy' {
    const p = this.body(id)
    if (!this.state.turnTaking) return this.say(id, voice) ? 'started' : 'busy'
    if (!validVoice(voice) || !voice.text.trim() || p.prepared || p.utterance) return 'busy'
    const intent = { voice, request: this.state.tick }
    if (!canStart(p, this.state.tick, intent)) {
      p.prepared = structuredClone(intent)
      return 'waiting'
    }
    return this.say(id, voice) ? 'started' : 'busy'
  }
  // Independent vocal and tactile onsets can coincide with a movement.
  say(id: string, voice: Voice) {
    if (!validVoice(voice)) return false
    const p = this.body(id)
    if (this.state.pacedSpeech) {
      if (p.utterance || p.prepared) return false
      const utterance = articulate(voice, this.state.tick)
      if (!utterance) return false
      p.utterance = utterance
      p.speechFrom = this.state.tick
      p.speechUntil = utterance.parts.at(-1)!.tick
    } else if (this.state.responsive) {
      p.speechFrom = this.state.tick
      p.speechUntil = this.state.tick + speechTicks(voice.text)
    } else if (this.state.westRooms)
      p.speechUntil = this.state.tick + Math.min(360, Math.max(60, voice.text.length * 4))
    this.emit(p, { kind: 'voice', voice, at: torso(p, 1.53) })
    if (this.state.responsive && !this.state.pacedSpeech) this.signalVoice()
    return true
  }
  private signalVoice() {
    const event = this.events.at(-1)!
    this.state.people.forEach((other, i) =>
      notice(this.state, other, event, 13 + ((i * 5 + this.state.tick) % 11)),
    )
  }
  private utter(p: Body, maskedFor?: string[]) {
    const line = p.utterance
    if (!line || line.parts[0].tick > this.state.tick) return
    const { text } = line.parts.shift()!
    this.emit(p, {
      kind: 'word',
      voice: { text, volume: line.volume },
      ...(maskedFor ? { maskedFor } : {}),
      at: torso(p, 1.53),
    })
    if (this.state.responsive) this.signalVoice()
    if (!line.parts.length) delete p.utterance
  }
  stimulate(id: string, touch: Touch) {
    this.emit(this.body(id), { kind: 'touch', touch })
  }
  private fail(p: Body, why: Failure) {
    this.emit(p, { kind: 'fail', why })
    this.release(p)
    p.queue = []
    p.revision++
  }
  private next(p: Body, queued: Queued) {
    if (!('order' in queued)) return this.begin(p, queued)
    const { order, ...step } = queued
    const command = prepare(p, step)
    if (!command || !validate(command)) return this.fail(p, 'blocked motion')
    this.begin(p, command, order)
    if (!p.active) return
    if (command.action === 'strike') this.fixate(p.id, command.toward, 55)
    if (command.action === 'point' && command.toward)
      this.fixate(p.id, command.toward, command.ticks)
    if ('at' in command && command.action !== 'sit') this.aimHand(p.id, command)
  }
  private begin(p: Body, command: Command, order?: Order) {
    if (command.action === 'look') delete p.fixation
    if (p.glance && command.action !== 'wait' && command.action !== 'speak') delete p.glance
    this.emit(p, { kind: 'start', command })
    p.revision++
    if (command.action === 'unsupported') {
      this.emit(p, { kind: 'gap', capability: command.capability })
      p.queue = []
      return
    }
    // Remembered footsteps carry their own bends. Test the surface at the
    // feet during travel, without consulting a map for a hidden detour.
    const path =
      command.action === 'walk'
        ? command.trail
          ? [...command.trail, command.to]
          : this.nav.route(p, command.to)
        : []
    if (!path) return this.fail(p, 'blocked path')
    p.active = { command, start: this.state.tick - 1, committed: false, path, blocked: 0 }
    if (order) p.active.order = order
    if (this.state.lowReach || this.state.leanReach) prepareBend(this.state, p)
    if (command.action === 'switch') {
      const failure = startChange(this.state, p, command.hand)
      if (failure) return this.fail(p, failure)
    }
    if (command.action === 'write') startWriting(p, command)
    if (command.action === 'sit') {
      const plan = findSeat(this.state, p, command.at)
      if (typeof plan === 'string') return this.fail(p, plan)
      if (!this.nav.clearPath(p, plan.stance)) return this.fail(p, 'blocked path')
      p.active.seat = plan
      if (distance(p, plan.stance) > 1e-7) p.active.path = [plan.stance]
    }
    if (command.action === 'point' && command.toward) {
      const why = indicate(this.state, p, command.hand, command.toward)
      if (why) return this.fail(p, why)
    }
    if (command.action === 'speak') {
      this.say(p.id, command.voice)
      p.active.committed = true
      p.last = 'speak'
    }
  }
  private travel(p: Body, yaw: number, steer?: { yaw: number; pace: number }, guidedPace?: number) {
    const a = p.active!,
      dest = a.path[0]
    const from = { x: p.x, z: p.z }
    const prior = p.steady
      ? {
          ...from,
          yaw: p.yaw,
          stride: p.stride,
          motion: p.motion,
          turn: p.turn,
          ...(p.spin !== undefined ? { spin: 0 } : {}),
          ...(p.velocity ? { velocity: atRestOnFoot() } : {}),
        }
      : undefined
    let attempt: Point | undefined
    const hold =
      a.command.action === 'walk' ? (a.command.holdYaw ?? faceTraffic(this.state, p)) : undefined
    const pace =
      hold !== undefined && dest
        ? stride(p.yaw, dest.x - p.x, dest.z - p.z).pace
        : (guidedPace ?? steer?.pace)
    const { blocked, arrived, footfall, diff } = advanceGait(p, 1 / hz, hold ?? steer?.yaw ?? yaw, {
      level: !!p.steady,
      dest: steer ? { x: p.x + Math.sin(steer.yaw), z: p.z + Math.cos(steer.yaw) } : dest,
      pace: p.work ? (pace ?? 1) * comfort(p) : pace,
      last: a.path.length === 1,
      rest:
        p.velocity && !steer && hold === undefined && a.path.length > 1
          ? a.path.slice(1)
          : undefined,
      obstructed: (to) => {
        attempt = to
        return (
          !!(p.velocity && !this.nav.clearPath(p, to)) ||
          !!(steer && (!this.nav.clearPath(p, to) || !this.nav.clearPath(to, dest))) ||
          !!(a.command.action === 'walk' && a.command.trail && !this.nav.clearPath(p, to)) ||
          blocksStep(this.state, p, to)
        )
      },
    })
    if (prior) {
      const resistance = advanceHands(this.state, p, true)
      if (resistance) {
        Object.assign(p, prior)
        touch(p, resistance, this.emit, 0.6)
        this.fail(p, 'blocked motion')
        return false
      }
    }
    const to = { x: p.x, z: p.z }
    this.emit(p, { kind: 'move', to, yaw: p.yaw })
    if (blocked) {
      delete a.steering
      if (
        yielding(this.state) &&
        a.command.action === 'walk' &&
        a.command.allowNear &&
        !a.command.trail &&
        blocksStep(this.state, p, a.command.to) &&
        distance(p, a.command.to) <= 0.84 &&
        this.nav.clearPath(p, a.command.to) &&
        !blockedByPanel(this.state, p, a.command.to)
      ) {
        // The next step is occupied. A named stop can finish on its near
        // edge, but never through a panel or on a precise displacement.
        a.path = []
        a.blocked = 0
        p.last = 'arrive'
        return true
      }
      if (!a.blocked)
        this.stimulate(p.id, {
          site: 'feet',
          direction: 'against',
          strength: 0.48,
        })
      if (guidedPace !== undefined) {
        this.fail(p, 'blocked path')
        return false
      }
      // On contact, try stepping clear on our right in the day layouts.
      // Only the next footfall is tested against other bodies. A closed door
      // or a genuinely occupied destination can still stop a walk.
      if (
        ++a.blocked === 14 &&
        (this.state.westRooms || this.state.floor) &&
        a.command.action === 'walk' &&
        !a.command.trail
      ) {
        if (this.state.contactRoutes && attempt && aroundContact(this.state, p, attempt))
          return false
        if (this.state.passing === 'adaptive' && sidestep(this.state, p, this.nav)) return false
        const goal = a.command.to
        const { facing } = a.command
        if (
          facing !== undefined &&
          (!this.state.passing || a.command.allowNear) &&
          distance(p, goal) < 0.94
        ) {
          // At a familiar stop, try the next standing space along its frontage.
          // No remote reservation or knowledge of who occupies the space.
          for (const side of [-1, 1]) {
            const beside = {
              x: goal.x + 0.71 * side * Math.cos(facing),
              z: goal.z - 0.71 * side * Math.sin(facing),
            }
            if (this.nav.clearPath(p, beside) && !blocksStep(this.state, p, beside)) {
              a.path = [beside]
              break
            }
          }
        } else if (distance(p, goal) > 0.75) {
          for (const side of [-1, 1]) {
            const pass = {
              x: p.x + side * 0.86 * Math.cos(p.yaw) - 0.1 * Math.sin(p.yaw),
              z: p.z - side * 0.86 * Math.sin(p.yaw) - 0.1 * Math.cos(p.yaw),
            }
            if (!this.nav.clearPath(p, pass) || blocksStep(this.state, p, pass)) continue
            const path = this.nav.route(pass, goal)
            if (path) {
              a.path = [pass, ...path]
              break
            }
          }
        }
      }
      if (a.blocked >= hz) this.fail(p, 'blocked path')
      return false
    }
    // Turning to try an alternate step is not progress past an obstacle.
    if (!this.state.passing || p.x !== from.x || p.z !== from.z) a.blocked = 0
    if (footfall && !p.feet) this.emit(p, { kind: 'noise', sound: 'step', at: { ...to, y: 0.01 } })
    if (guidedPace !== undefined) return false
    if (arrived) a.path.shift()
    if (dest && !a.path.length) p.last = 'arrive'
    return dest ? !a.path.length : Math.abs(diff) < (p.spin === undefined ? 0.02 : 1e-7) && !p.spin
  }
  // A cancelled walk can take another step before stopping. Keep the
  // same vetoes on ground, contact and carried loads during braking.
  private stopFeet(p: Body) {
    if (!rolling(p)) {
      advanceGait(p, 1 / hz, p.yaw)
      return
    }
    const before = {
      x: p.x,
      z: p.z,
      motion: p.motion,
      stride: p.stride,
      yaw: p.yaw,
      turn: p.turn,
      ...(p.spin !== undefined ? { spin: 0 } : {}),
    }
    const { footfall } = advanceGait(p, 1 / hz, p.yaw, {
      level: !!p.steady,
      obstructed: (to) => !this.nav.clearPath(p, to) || blocksStep(this.state, p, to),
    })
    const resistance = p.steady && advanceHands(this.state, p, true)
    if (resistance) {
      Object.assign(p, before)
      p.velocity = atRestOnFoot()
      touch(p, resistance, this.emit, 0.6)
    } else if (footfall && !p.feet)
      this.emit(p, { kind: 'noise', sound: 'step', at: { x: p.x, z: p.z, y: 0.01 } })
    this.emit(p, { kind: 'move', to: { x: p.x, z: p.z }, yaw: p.yaw })
  }

  private act(p: Body) {
    const a = p.active!
    const c = a.command,
      age = this.state.tick - a.start
    const guided = !!a.correction
    if (guided) {
      adjustReach(a, this.state.tick)
      if (a.incline) extendLean(this.state, p)
    }
    if (a.bend && !adjust(this.state, p)) {
      this.fail(p, 'blocked motion')
      return false
    }
    switch (c.action) {
      case 'sit': {
        const plan = a.seat!
        if (!p.support) {
          const dest = a.path[0]
          if (dest) {
            this.travel(p, Math.atan2(dest.x - p.x, dest.z - p.z))
            return false
          }
          if (!p.fixation) this.look(p, { yaw: 0, pitch: 0.07 })
          if (!this.travel(p, plan.yaw) || p.motion > 0.005 || Math.abs(p.turn) > 0.03) return false
          if (!feetReady(p)) return false
          const failure = seatClear(this.state, p, plan.height)
          if (failure) {
            this.fail(p, failure)
            return false
          }
          p.support = { surface: plan.surface, height: plan.height, descent: 0 }
        }
        if (++p.support.descent === seatTicks) {
          p.last = 'contact'
          return true
        }
        return false
      }
      case 'stand':
        if (p.support && --p.support.descent > 0) return false
        delete p.support
        return true
      case 'walk': {
        if (c.follow !== undefined) {
          const step = guidedStep(p, this.state.tick, c.follow)
          if (!step) {
            this.stopFeet(p)
            return true
          }
          a.path = [step.to]
          return this.travel(p, step.yaw, undefined, step.pace)
        }
        const steer =
          this.state.passing && c.holdYaw === undefined
            ? anticipate(this.state, p, this.nav)
            : undefined
        const dest = a.path[0]
        if (dest) {
          const done = this.travel(
            p,
            distance(p, dest) > 1e-6 ? Math.atan2(dest.x - p.x, dest.z - p.z) : p.yaw,
            steer,
          )
          // Evaluate the actual end of the step, including changes to the route.
          if (p.active && yielding(this.state) && stalled(this.state.tick, p)) {
            this.fail(p, 'blocked path')
            return false
          }
          return done && c.facing === undefined
        }
        if (p.fixation) return this.travel(p, c.facing ?? p.yaw)
        const pitch = clamp(c.pitch ?? 0.07, -0.85, 1.35)
        const diff = pitch - p.gaze.pitch
        p.gaze.pitch += clamp(diff, -0.048, 0.048)
        p.gaze.yaw -= clamp(p.gaze.yaw, -0.066, 0.066)
        return (
          this.travel(p, c.facing ?? p.yaw) && Math.abs(diff) < 0.05 && Math.abs(p.gaze.yaw) < 0.01
        )
      }
      case 'turn':
        return this.travel(p, c.yaw)
      case 'look':
        return this.look(p, c.gaze)
      case 'point':
      case 'speak':
      case 'wait':
        return age >= c.ticks
      case 'bow':
        return age >= durations.bow * hz
      case 'unsupported':
        return true
      case 'release':
      case 'strike': {
        const result = drive(this.state, p, c, this.emit)
        if (typeof result === 'string') {
          this.fail(p, result)
          return false
        }
        return result
      }
      case 'write': {
        const failure = write(this.state, p, c, this.emit)
        if (failure) {
          this.fail(p, failure)
          return false
        }
        return age >= handTicks(c, a)
      }
      default: {
        if (!a.committed && age >= contactTick) {
          const failure =
            c.action === 'switch'
              ? changeHands(this.state, p, c.hand, this.emit)
              : contact(
                  this.state,
                  p,
                  guided && a.contactAt && (c.action === 'reach' || c.action === 'accept')
                    ? { ...c, at: a.contactAt }
                    : c,
                  this.emit,
                )
          if (failure) {
            this.fail(p, failure)
            return false
          }
          a.committed = true
          p.revision++
        }
        if (c.action === 'switch') return age >= exchangeTicks
        if (c.action === 'slide' && a.slide) {
          const failure = moveSlide(this.state, p, c, this.emit)
          if (failure) {
            this.fail(p, failure)
            return false
          }
        }
        if (a.panel !== undefined) {
          const failure = movePanel(this.state, p, c, this.emit)
          if (failure) {
            this.fail(p, failure)
            return false
          }
        }
        if (a.hinge !== undefined) {
          const failure = moveLid(this.state, p, c, this.emit)
          if (failure) {
            this.fail(p, failure)
            return false
          }
        }
        return age >= handTicks(c, a)
      }
    }
  }
  step() {
    const surfaces = beforeMotion(this.state)
    this.state.tick++
    const firstEvent = this.events.length
    const before = this.state.interoception
      ? this.state.people.map(({ x, z, yaw }) => ({ x, z, yaw }))
      : undefined
    for (const [index, p] of this.state.people.entries()) {
      const prior = p.feet ? (before?.[index] ?? { x: p.x, z: p.z, yaw: p.yaw }) : undefined
      const velocity = p.velocity,
        spin = p.spin
      if (p.brace) advanceBrace(p)
      if (p.head && this.state.tick >= headEnd(p.head)) delete p.head
      if (p.expression && this.state.tick >= finishFace(p.expression)) delete p.expression
      if (p.recovery) recover(p, this.state.tick)
      p.cold = clamp(p.cold + (this.state.coldPerSecond ?? 0) / hz)
      // Interrupted halfway through a transfer, recover to the feet first.
      // A seated person may talk, look or reach without losing support.
      if (
        !p.active &&
        p.support &&
        (p.support.descent < seatTicks ||
          ['walk', 'turn', 'sit', 'bow'].includes(p.queue[0]?.action))
      )
        this.begin(p, { action: 'stand' })
      if (
        !p.active &&
        !p.recovery?.bend &&
        p.queue.length &&
        (!rolling(p) || p.queue[0]?.action === 'walk') &&
        !(
          p.recovery &&
          (p.recovery.active.stroke ||
            driving(p.queue[0]) ||
            p.recovery.active.change ||
            p.queue[0].action === 'switch')
        ) &&
        !(p.utterance && p.queue[0].action === 'speak')
      )
        this.next(p, p.queue.shift()!)
      const action = p.active?.command.action
      const direct =
        p.active?.command.action === 'walk' &&
        (p.active.command.holdYaw !== undefined || faceTraffic(this.state, p) !== undefined)
      if (this.state.responsive && !p.fixation) {
        if (action === 'walk' && !p.active!.path.length) delete p.glance
        if (p.glance) orient(p, this.state.tick)
        else if (!direct && ((action === 'walk' && p.active!.path.length) || action === 'turn')) {
          if (p.carriage) p.gaze.yaw += clamp(turnLead(p) - p.gaze.yaw, -0.087, 0.087)
          else p.gaze.yaw -= clamp(p.gaze.yaw, -0.046, 0.046)
          p.gaze.pitch += clamp(0.065 - p.gaze.pitch, -0.027, 0.027)
        }
      }
      if (action !== 'walk' && action !== 'turn' && (action !== 'sit' || p.support))
        this.stopFeet(p)
      const finished = p.active && this.act(p)
      const stopped = p.steady && advanceHands(this.state, p)
      const command = p.active?.command
      if (
        stopped &&
        command &&
        (command.action === 'switch' ||
          (command.action === 'release' && command.side === stopped) ||
          ('hand' in command && command.hand === stopped) ||
          command.action === 'sit' ||
          p.active?.bend)
      ) {
        touch(p, stopped, this.emit, 0.6)
        this.fail(p, 'blocked motion')
      } else if (finished && p.active) {
        p.active = null
        p.revision++
        this.emit(p, { kind: 'finish' })
      }
      if (p.inertia) advanceInertia(p.inertia, velocity!, p.velocity!, spin!, p.spin!)
      if (prior && stepFeet(p, prior, direct, this.state.passing === 'adaptive')) {
        const foot = p.feet![p.feet!.next === 'left' ? 'right' : 'left']
        this.emit(p, { kind: 'noise', sound: 'step', at: { x: foot.x, z: foot.z, y: 0.01 } })
      }
      carryThrough(p)
      if (p.fixation) {
        // An initial coordinated glance can follow the felt hand on
        // a moving surface. Looking elsewhere replaces the fixation.
        const a = p.active
        if (
          p.fixation.hand &&
          a?.contactAt &&
          'hand' in a.command &&
          a.command.hand === p.fixation.hand &&
          ['open', 'close', 'slide'].includes(a.command.action)
        ) {
          p.fixation.target = { ...a.contactAt }
          p.fixation.until = Math.max(p.fixation.until, this.state.tick + 8)
        }
        const { target, until, motion } = p.fixation
        if (motion && !('yaw' in target)) {
          const d = this.state.tick - motion.tick
          const v = motion.velocity
          const bearing = bearingTo(p, {
            x: target.x + v.x * d,
            y: target.y + v.y * d,
            z: target.z + v.z * d,
          })
          if (a?.alignment) bearing.yaw -= clamp(0.38 * bearing.yaw, -0.47, 0.47)
          this.look(p, bearing)
        } else this.look(p, 'yaw' in target ? target : bearingTo(p, target))
        if (this.state.tick >= until) delete p.fixation
      }
      if (p.neck) followGaze(p)
    }
    if (this.state.dynamics) {
      const disturbed = this.events
        .slice(firstEvent)
        .some(
          (e) =>
            e.kind === 'transfer' ||
            e.kind === 'shift' ||
            e.kind === 'panel' ||
            e.kind === 'lid' ||
            e.kind === 'door',
        )
      advanceRigid(this.state, this.events, disturbed, surfaces)
      if (this.state.avoidance)
        for (let n = firstEvent; n < this.events.length; n++) {
          const e = this.events[n]
          if (e.kind !== 'touch' || e.touch.direction !== 'against' || e.touch.strength < 0.46)
            continue
          if (e.touch.site === 'head' || e.touch.site === 'torso')
            recoil(this.body(e.actor), e.touch.strength)
        }
      if (this.state.responsive)
        for (let n = firstEvent; n < this.events.length; n++) {
          const e = this.events[n]
          if (e.kind !== 'noise' || e.level === undefined) continue
          this.state.people.forEach((p, i) =>
            startle(p, hear(this.state, p, e), 12 + ((this.state.tick + 5 * i) % 11)),
          )
        }
    }
    // Resolve transfers first so the new owner bears the load on the same
    // tick regardless of which actor was stepped first.
    if (before) this.state.people.forEach((p, i) => exert(this.state, p, before[i]))
    // All speakers and listeners have moved before testing this word.
    if (this.state.pacedSpeech) {
      const masks = this.state.competingSpeech ? listenTogether(this.state) : undefined
      for (const p of this.state.people) this.utter(p, masks?.get(p.id))
      // Everyone samples the same completed tick before any new onset.
      // Listeners can start together or talk over a particularly long line.
      if (this.state.turnTaking)
        for (const p of this.state.people) {
          const plan = p.prepared
          if (!plan || !canStart(p, this.state.tick, plan)) continue
          delete p.prepared
          if (!this.say(p.id, plan.voice)) throw Error('Invalid prepared speech')
        }
    }
  }
  advance(ticks: number) {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new Error('Expected a count of ticks')
    for (let i = 0; i < ticks; i++) this.step()
  }
}
