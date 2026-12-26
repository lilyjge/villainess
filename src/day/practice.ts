import { beginFollowing, guideHand, refineHand, renew } from '../agent/follow.ts'
import { Pursuit } from '../perception/pursuit.ts'
import { LocalLog } from './capture.ts'
import { Steering, type Direction } from './steering.ts'
import type { Rounds } from './rounds.ts'
import { aim, enact } from '../agent/enact.ts'
import { maxSteps, lesson, type Movement, type Aimed, type Lesson } from '../content/lesson.ts'
import { remember } from '../perception/cue.ts'
import { busy } from '../agent/repeat.ts'
import { clamp } from '../core/plan.ts'
import type { UV } from '../perception/projection.ts'
import type { Eyes } from '../perception/eyes.ts'
import { held } from '../world/geometry.ts'
import { correctable } from '../world/correction.ts'
import type { Hand } from '../world/types.ts'

export type Target = Aimed | { action: 'follow'; gap: number | 'beside' }
type Input = Movement | { action: 'stop' }

// The displayed eye image is contained in, never stretched across, its box.
// Reject the black letterbox margin instead of clamping to a visible point.
export function aimAt(
  x: number,
  y: number,
  width: number,
  height: number,
  aspect = 1.6,
): UV | null {
  if (
    ![x, y, width, height, aspect].every(Number.isFinite) ||
    !(width > 0 && height > 0 && aspect > 0)
  )
    return null
  const w = Math.min(width, height * aspect)
  const u = (x - width / 2) / w + 0.5,
    v = ((y - height / 2) * aspect) / w + 0.5
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [u, v] : null
}

// Optional local control. Only one resident is guided. The others keep
// sensing and deciding. There is no provider, goal interpreter or object list.
export class Practice {
  readonly log: LocalLog
  private run: Rounds
  private steering = new Steering()
  private chase?: { eyes: Pick<Eyes, 'follow'>; tracker: Pursuit; next: number }
  example?: { steps: Lesson; ended?: string }
  demonstrate() {
    if (!this.body || busy(this.body)) return false
    this.example = { steps: [] }
    return true
  }
  get canTry() {
    return !!this.example?.steps.length && !!this.body && !busy(this.body)
  }
  private ready(looking = false) {
    if (!this.example) return true
    const { steps, ended } = this.example,
      p = this.body
    if (!p || ended) return false
    if (looking && steps.length > 0 && p.active?.command.action === 'look') return true
    if (busy(p)) this.report('let this finish')
    else if (steps.length >= maxSteps) this.report('demonstration full')
    else return true
    return false
  }
  private end(reason: string) {
    if (this.example && !this.example.ended) {
      this.example.steps.pop()
      this.example.ended = reason
    }
  }
  private message = ''
  private until = 0
  private switched?: Hand
  // Select the receiving hand only after a real transfer. An interruption
  // before contact leaves the player's choice intact.
  takeHandChange() {
    const hand = this.switched
    this.switched = undefined
    return hand
  }
  constructor(run: Rounds) {
    this.run = run
    this.log = new LocalLog(run)
  }
  get seat() {
    return this.run.guided
  }
  get places() {
    return this.seat === undefined ? [] : Object.keys(this.run.known(this.seat))
  }
  private get body() {
    return this.seat === undefined ? undefined : this.run.world.state.people[this.seat]
  }
  private report(text: string, duration = 120) {
    this.message = text
    this.until = this.run.world.state.tick + duration
  }
  get status() {
    const p = this.body
    if (!p) return ''
    const s = this.run.world.state
    const load = (h: Hand) => (held(s, p, h) ? 'holding' : 'free')
    const act = p.active?.command.action ?? p.queue[0]?.action
    const posture = p.bend ? 'stooping' : p.support ? 'seated' : 'standing'
    return [
      s.tick < this.until ? this.message : this.chase ? 'following' : (act ?? posture),
      'L ' + load('left'),
      'R ' + load('right'),
    ].join(' · ')
  }
  guide(seat?: number, keepMotion = false) {
    if (seat === this.seat) return
    this.dropKeys()
    if (this.chase && this.body) {
      this.run.world.cancel(this.body.id, true)
      this.chase = undefined
    }
    this.switched = undefined
    this.example = undefined
    this.run.guideSeat(seat, keepMotion)
    this.log.input()
    this.until = 0
  }
  private steer(motion: ReturnType<Steering['next']>, changed = false) {
    const p = this.body
    if (!motion || !p) return
    const { world } = this.run
    this.chase = undefined
    if (motion === 'stop') {
      world.cancel(p.id)
    } else {
      const old = p.queue.length
      if (!world.enqueue(p.id, motion)) return
      world.replaceEarlier(p.id, old)
      if (changed && !(motion.action === 'walk' && motion.holdYaw !== undefined))
        world.releaseGaze(p.id)
    }
    if (changed)
      this.record(
        { action: motion === 'stop' ? 'stop' : motion.action === 'turn' ? 'turn' : 'step' },
        true,
      )
    else this.log.input()
  }
  key(key: Direction, pressed: boolean, hold = false) {
    const p = this.body
    if (this.example) {
      if (pressed) {
        if (key === 'q' || key === 'e')
          this.use({ action: 'turn', by: ((key === 'q' ? 1 : -1) * Math.PI) / 4 })
        else
          this.use({
            action: 'step',
            left: key === 'a' ? 0.36 : key === 'd' ? -0.36 : 0,
            forward: key === 'w' ? 0.36 : key === 's' ? -0.36 : 0,
          })
      }
      return
    }
    if (p) this.steer(this.steering.change(key, pressed, p, this.run.world.state.tick, hold), true)
  }
  dropKeys() {
    if (this.steering.clear()) this.steer('stop', true)
  }
  step() {
    const { world } = this.run
    const guided = this.body
    if (guided) this.steer(this.steering.next(guided, world.state.tick))
    this.run.step(this.log.capture)
    const p = this.body
    if (!p) return
    const { events, state } = world
    const chase = this.chase
    if (chase?.tracker.reaching) {
      if (!p.active || !correctable(p.active)) this.chase = undefined
      else if (state.tick >= chase.next) {
        if (!chase.eyes.follow(state, p, chase.tracker)) this.chase = undefined
        else {
          if (refineHand(p, chase.tracker, state.tick)) this.log.input()
          if (!chase.tracker.reaching) this.chase = undefined
          else chase.next = state.tick + 10
        }
      }
    } else if (chase) {
      if (p.active?.command.action !== 'walk' || p.active.command.follow === undefined)
        this.chase = undefined
      else if (state.tick >= chase.next) {
        if (!chase.eyes.follow(state, p, chase.tracker) || !renew(world, p, chase.tracker)) {
          this.report(chase.tracker.status === 'lost' ? 'lost sight' : 'finished following')
          this.chase = undefined
        } else chase.next = state.tick + 10
        this.log.input()
      }
    }
    for (let i = events.length - 1; i >= 0 && events[i].tick === state.tick; i--) {
      const e = events[i]
      if (e.actor !== p.id) continue
      if (e.kind === 'fail') {
        // A blocked load or a missed step ends this press.
        this.steering.clear()
        this.end(e.why)
        this.report(e.why)
      } else if (e.kind === 'transfer' && !e.via) {
        if ('owner' in e.to && 'owner' in e.from && e.to.owner === e.from.owner) {
          this.switched = e.to.hand
          this.report('moved to ' + e.to.hand + ' hand')
        } else if ('at' in e.to && p.active?.command.action === 'release') {
          this.report(p.active.command.power ? 'tossed' : 'let go')
        } else
          this.report('at' in e.to ? 'set down' : e.to.owner === p.id ? 'picked up' : 'released')
      } else if (e.kind === 'touch' && p.active?.command.action === 'strike') this.report('contact')
      else if (
        e.kind === 'touch' &&
        ['feet', 'legs', 'torso', 'head'].includes(e.touch.site) &&
        e.touch.direction === 'against'
      )
        this.report('pressure on ' + e.touch.site)
      else if (e.kind === 'door') this.report(e.open ? 'opened' : 'closed')
      else if (e.kind === 'mark' && e.first) this.report('writing')
      else if (e.kind === 'shift' && e.first) this.report('sliding')
    }
  }
  private record(action: Input | Target | { action: 'step' | 'turn' | 'stop' }, ok: boolean) {
    if (!ok || this.seat === undefined) {
      this.report(action.action === 'speak' ? 'finish speaking first' : 'try again')
      return false
    }
    this.log.input({
      seat: this.seat,
      tick: this.run.world.state.tick,
      action: { action: action.action, ...('place' in action ? { place: action.place } : {}) },
      ...(action.action === 'speak' ? { speech: action.speech } : {}),
      result: { status: 'finished', ...(action.action === 'speak' ? { spoken: true } : {}) },
    })
    this.report(action.action, 40)
    return true
  }
  point(
    eyes: Pick<Eyes, 'onScreen'> & Partial<Pick<Eyes, 'follow' | 'study'>>,
    uv: UV,
    request: Target,
  ) {
    const p = this.body
    if (!p || !this.ready()) return false
    if (request.action === 'follow') {
      if (this.example) {
        this.report('follow is live only')
        return false
      }
      if (!eyes.follow) return false
      const tracker = new Pursuit()
      const { world } = this.run
      const old = p.queue.length
      if (
        !eyes.follow(world.state, p, tracker, true) ||
        !beginFollowing(world, p, tracker, world.state.tick, uv, request.gap)
      ) {
        this.report(p.support ? 'stand up first' : 'try a clearer detail')
        return false
      }
      world.replaceEarlier(p.id, old)
      this.steering.clear()
      this.chase = {
        eyes: { follow: eyes.follow.bind(eyes) },
        tracker,
        next: world.state.tick + 10,
      }
      return this.record(request, true)
    }
    const example = this.example
    const applied = example
      ? !!eyes.study?.(this.run.world.state, p, true, (field, depth) => {
          const cue = remember(field, uv)
          if (!cue) return false
          const step = { target: request, cue, yaw: p.gaze.yaw, pitch: p.gaze.pitch }
          if (!aim(this.run.world, p, depth, field.frame, uv, request)) return false
          example.steps.push(structuredClone(step))
          return true
        })
      : eyes.onScreen(this.run.world.state, p.id, (depth, frame) =>
          aim(this.run.world, p, depth, frame, uv, request),
        )
    if (applied) {
      this.chase = undefined
      if (request.action !== 'look') this.steering.clear()
      // The displayed eye is still at this tick. Start from its colour and
      // depth only. A flat or obscured patch leaves the original aim alone.
      if (eyes.follow && (request.action === 'reach' || request.action === 'accept')) {
        const { state } = this.run.world
        const tracker = new Pursuit()
        if (
          eyes.follow(state, p, tracker, true) &&
          guideHand(p, tracker, state.tick, state.tick, uv)
        ) {
          this.chase = { eyes: { follow: eyes.follow.bind(eyes) }, tracker, next: state.tick + 10 }
        }
      }
    }
    return this.record(request, applied)
  }
  use(input: Input) {
    const p = this.body
    if (!p || this.seat === undefined) return false
    const { world } = this.run
    const example = this.example
    if (example) {
      if (input.action === 'stop') {
        if (busy(p)) this.end('stopped')
      } else if (!this.ready(input.action === 'look')) return false
      if (input.action === 'look')
        input = {
          action: 'look',
          yaw: clamp(input.yaw, -1.25, 1.25),
          pitch: clamp(input.pitch, -0.85, 1.35),
        }
    }
    const applied = enact(world, p, this.run.known(this.seat), input)
    if (applied && example && input.action !== 'stop') {
      const prior = example.steps.at(-1)
      if (input.action === 'look' && prior && 'move' in prior && prior.move.action === 'look')
        example.steps.pop()
      example.steps.push(...lesson([{ move: input }]))
    }
    if (applied && !['speak', 'nod', 'shake', 'smile'].includes(input.action))
      this.chase = undefined
    if (applied && !['look', 'speak', 'nod', 'shake', 'smile'].includes(input.action))
      this.steering.clear()
    return this.record(input, applied)
  }
}
