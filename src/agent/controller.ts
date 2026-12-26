import { beginFollowing } from './follow.ts'
import { hz, type Command, type Hand, type Voice } from '../world/types.ts'
import type { Move } from '../world/sequence.ts'
import { controls, type HandRequest, type Request } from '../perception/actions.ts'
import type { Projections, UV } from '../perception/projection.ts'
import { encode } from '../perception/adapter.ts'
import type { Run, Witness } from '../perception/run.ts'
import type { World } from '../world/world.ts'

type Pixel = { frame: number; uv: UV }
type Attempt =
  | ({ action: 'strike'; side: Hand; limb: 'hand' | 'foot'; power: number } & Pixel)
  | { action: 'release'; side: Hand; power: number }
  | ({ action: 'approach'; shortOf: number } & Pixel)
  | ({ action: 'follow'; gap: number | 'beside' } & Pixel)
  | ({ action: 'look' | 'walk' | 'sit' | 'watch' } & Pixel)
  | { action: 'offer'; extend: [number, number, number]; holdSeconds: number; hand: Hand }
  | { action: 'switch'; fromHand: Hand }
  | (HandRequest & Pixel)
  | { action: 'walk'; place: string }
  | { action: 'walk' | 'step'; left: number; forward: number }
  | { action: 'turn'; degrees: number }
  | { action: 'look'; yaw: number; pitch: number }
  | { action: 'point'; hand: Hand }
  | { action: 'point'; hand: Hand; frame: number; pointAt: UV }
  | { action: 'bow'; lowerEyes: boolean }
  | { action: 'stand' | 'wait' | 'speak' | 'resume' | 'discard' | 'continue' }
  | { action: 'try'; capability: string }

type Act =
  Attempt | { action: 'sequence'; sequence: Attempt[] } | { action: 'walk'; retrace: number }

export type Decision = {
  observation: string
  indication: 'left' | 'right' | 'ahead' | 'behind' | 'unclear' | 'none'
  intention: string
  evidence: string[]
  action: Act
  speech: Voice | null
}

export type Mode = 'facts' | 'vision' | 'description'
export type Packet = ReturnType<typeof encode>
export type Rehearsal = {
  beforeStep: (world: World) => void
  pauseOnWords: boolean
}

// A controlled observation schedule for the paused experiment. Ask for the
// current view at each mark regardless of motion, then bundle those views.
// This does not change the ordinary attention filter or infer when to look.
export function observe(history: Witness[], mode: Mode): Packet {
  const latest = history.at(-1)
  if (!latest) throw Error('No private observation')
  const views = history.map(({ seat, selected }) => {
    const view = selected.images.at(-1)
    if (seat !== latest.seat || !view?.png || view.tick !== selected.tick)
      throw Error('Missing contemporary private view')
    return view
  })
  return encode(
    {
      tick: latest.selected.tick,
      triggers: ['inspection'],
      self: latest.selected.self,
      images: mode === 'facts' ? [] : views,
      sensations: history.flatMap((w) => w.selected.sensations),
    },
    latest.personal,
  )
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

// Only the body's own controller translates relative turns or image points.
// The model cannot pass a command, an object identifier or a world position.
function translate(a: Attempt, packet: Packet, yaw: number, speech: Voice | null): Request | null {
  if (a.action === 'release' || a.action === 'strike') {
    if (!packet.actions.includes(a.action) || 'at' in a || 'toward' in a || 'offset' in a)
      return null
    const { action, power, side } = a
    if (action === 'release') return 'frame' in a || 'uv' in a ? null : { action, power, side }
    if (!packet.targets.some((i) => i.frame === a.frame)) return null
    return { action, power, side, limb: a.limb, frame: a.frame, uv: a.uv }
  }
  if (a.action === 'step') {
    if (!packet.actions.includes('step') || 'frame' in a || 'uv' in a || 'offset' in a) return null
    return { action: 'step', left: a.left, forward: a.forward }
  }
  if (a.action === 'switch') {
    if (!packet.actions.includes('switch') || 'frame' in a || 'uv' in a || 'offset' in a)
      return null
    return { action: 'switch', hand: a.fromHand }
  }
  if ('frame' in a) {
    if (!packet.targets.some((i) => a.frame === i.frame)) return null
    if (a.action === 'point')
      return { action: 'point', hand: a.hand, frame: a.frame, uv: a.pointAt, ticks: 96 }
    const point = { frame: a.frame, uv: a.uv }
    if (a.action === 'watch' || a.action === 'follow') return null
    if (a.action === 'sit') return { action: 'sit', ...point }
    if (a.action === 'approach') return { action: a.action, ...point, shortOf: a.shortOf }
    if (a.action === 'write' && !packet.actions.includes('write')) return null
    if (a.action === 'write')
      return { action: 'write', ...point, hand: a.hand, text: a.text, size: a.size }
    if (a.action === 'slide') return { action: a.action, ...point, hand: a.hand, shift: a.shift }
    if (a.action === 'offer') return { action: 'offer', ...point, hand: a.hand }
    if ('hand' in a) return { action: a.action, ...point, hand: a.hand }
    return { action: a.action, ...point }
  }
  switch (a.action) {
    case 'offer':
      if (!Number.isFinite(a.holdSeconds) || a.holdSeconds < 1 || a.holdSeconds > 18) return null
      return {
        action: 'offer',
        hand: a.hand,
        offset: a.extend,
        holdTicks: Math.round(hz * a.holdSeconds),
      }
    case 'turn':
      return { action: 'turn', yaw: yaw + radians(a.degrees) }
    case 'walk':
      return 'place' in a ? null : { action: 'walk', offset: [a.left, 0, a.forward] }
    case 'look':
      return { action: 'look', gaze: { yaw: radians(a.yaw), pitch: radians(a.pitch) } }
    case 'point':
      return { action: 'point', ticks: hz, hand: a.hand }
    case 'bow':
      return { action: 'bow', lowerEyes: a.lowerEyes }
    case 'stand':
      return { action: 'stand' }
    case 'wait':
      return { action: 'wait', ticks: hz }
    case 'speak':
      return speech && { action: 'speak', voice: speech, ticks: hz }
    default:
      return null
  }
}

export function issue(
  run: Run,
  depth: Projections,
  id: string,
  packet: Packet,
  choice: Pick<Decision, 'action' | 'speech'>,
  coordinated = false,
  recalledFrame?: number,
) {
  const { world } = run
  const body = world.body(id)
  const actor = controls(run, depth, id)
  const a = choice.action
  function destination(name: string): Command | null {
    const known = run.channel(id).destinations
    if (!known || !Object.hasOwn(known, name) || !packet.personal.places.includes(name)) return null
    const { x, z, yaw: facing, pitch } = known[name]
    return {
      action: 'walk',
      to: { x, z },
      facing,
      pitch,
      ...(world.state.passing ? { allowNear: true } : {}),
    }
  }
  function step(c: Attempt): Move | null {
    if (!c || typeof c.action !== 'string') return null
    if ('place' in c) return c.action === 'walk' ? destination(c.place) : null
    if (c.action === 'try') return { action: 'unsupported', capability: c.capability }
    if (c.action === 'turn') return { action: 'turn', by: radians(c.degrees) }
    const request = translate(c, packet, body.yaw, null)
    return request ? actor.plan(request) : null
  }
  function attempt() {
    if ('retrace' in a) {
      if (recalledFrame !== a.retrace || !packet.actions.includes('retrace')) return false
      const walk = run.channel(id).path?.retrace(a.retrace, world.state.tick, body)
      return !!walk && world.enqueue(id, walk)
    }
    if (a.action === 'sequence') {
      if (
        !packet.actions.includes('sequence') ||
        !Array.isArray(a.sequence) ||
        a.sequence.length < 2 ||
        a.sequence.length > 3
      )
        return false
      const steps = a.sequence.map(step)
      return steps.every((c) => c !== null) && world.sequence(id, steps)
    }
    if (a.action === 'follow') {
      if (!packet.actions.includes('follow') || !packet.targets.some((t) => t.frame === a.frame))
        return false
      return beginFollowing(world, body, depth.tracker(id), a.frame, a.uv, a.gap)
    }
    if (a.action === 'watch') {
      if (!packet.actions.includes('watch') || !packet.targets.some((t) => t.frame === a.frame))
        return false
      const aim = depth.tracker(id)?.follow(a.frame, a.uv, world.state.tick)
      return !!aim && world.fixate(id, aim.target, aim.ticks, aim.velocity)
    }
    if ('place' in a) {
      const goal = destination(a.place)
      return !!goal && world.enqueue(id, goal)
    }
    if (a.action === 'try')
      return world.enqueue(id, { action: 'unsupported', capability: a.capability })
    if (a.action === 'resume') return actor.resume()
    if (a.action === 'continue') return true
    if (a.action === 'discard') {
      if (!body.paused || body.active || body.queue.length) return false
      actor.cancel()
      return true
    }
    const request = translate(a, packet, body.yaw, choice.speech)
    return !!request && (coordinated ? actor.coordinate(request) : actor.attempt(request))
  }
  const accepted = attempt()
  if (choice.speech && a.action !== 'speak') world.say(id, choice.speech)
  return accepted
}

export class Controller {
  private run: Run
  private id: string
  private actor: ReturnType<typeof controls>
  private depth: Projections
  private marks: Witness[] = []

  constructor(run: Run, depth: Projections, id: string) {
    this.run = run
    this.depth = depth
    this.actor = controls(run, depth, id)
    this.id = id
  }

  // Only time spent moving, speaking, waiting or inspecting advances the
  // world. All other actors take recorded steps on the same clock.
  sample(tick: number) {
    const { run, id } = this
    const c = run.channel(id)
    const delay = tick - run.world.state.tick
    if (delay < 0) throw Error('Observation is in the past')
    if (delay > 0) {
      c.pending = true
      run.advance(delay - 1)
      c.pending = false
      this.actor.inspect()
      run.step()
    } else run.capture()
    if (!c.latest || c.latest.selected.tick !== tick) throw Error('Expected a camera sample')
    this.marks.push(c.latest)
  }

  input(mode: Mode) {
    return observe(this.marks, mode)
  }

  apply(choice: Decision, mode: Mode, rehearsal?: Rehearsal) {
    const { run, id, actor } = this
    const { world } = run
    const body = world.body(id)
    const packet = this.input(mode)
    if (packet.tick !== world.state.tick) throw Error('The experiment clock was not paused')
    const before = this.marks.at(-1)!
    this.marks = []
    if (body.active || body.queue.length) actor.cancel()
    const accepted = issue(run, this.depth, id, packet, choice)
    const channel = run.channel(id)
    channel.pending = true
    while (body.active || body.queue.length) {
      if (world.state.tick - packet.tick >= 40 * hz) throw Error('Action exceeded fixture duration')
      rehearsal?.beforeStep(world)
      const cursor = run.signals.length
      run.step()
      if (
        rehearsal?.pauseOnWords &&
        run.signals
          .slice(cursor)
          .some(
            ({ seat, observed }) =>
              seat === before.seat && observed.sense === 'hearing' && observed.words,
          )
      )
        actor.interrupt('I heard someone speak.')
    }
    const now = world.state.tick
    this.sample(now + channel.sensors.untilNextView(now))
    // A new load may be outside the current field of view. Keep the actual
    // pre-contact image for the next choice, without repeating old sounds or
    // implying the item is still there. Use only the two private hand samples.
    const after = channel.latest!.selected
    if (
      after.tick - before.selected.tick <= 3 * hz &&
      (['left', 'right'] as const).some(
        (hand) =>
          before.selected.self.hands[hand] === 'empty' && after.self.hands[hand] !== 'empty',
      )
    ) {
      this.marks.unshift({ ...before, selected: { ...before.selected, sensations: [] } })
    }
    return accepted
  }
}
