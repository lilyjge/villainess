import { hz, type Hand, type Manipulation, type Voice } from '../world/types.ts'
import { controls, type Request } from '../perception/actions.ts'
import type { Projections, UV } from '../perception/projection.ts'
import { encode } from '../perception/adapter.ts'
import type { Run, Witness } from '../perception/run.ts'

type Pixel = { frame: number; uv: UV }
type Act =
  | ({ action: 'look' | 'walk' } & Pixel)
  | ({ action: Manipulation['action']; hand: Hand } & Pixel)
  | { action: 'walk'; left: number; forward: number }
  | { action: 'turn'; degrees: number }
  | { action: 'look'; yaw: number; pitch: number }
  | { action: 'point'; hand: Hand }
  | { action: 'bow'; lowerEyes: boolean }
  | { action: 'wait' | 'speak' }
  | { action: 'try'; capability: string }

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
function translate(a: Act, packet: Packet, yaw: number, speech: Voice | null): Request | null {
  if ('frame' in a) {
    if (!packet.images.some((i) => a.frame === i.frame)) return null
    const point = { frame: a.frame, uv: a.uv }
    if ('hand' in a) return { action: a.action, ...point, hand: a.hand }
    return { action: a.action, ...point }
  }
  switch (a.action) {
    case 'turn':
      return { action: 'turn', yaw: yaw + radians(a.degrees) }
    case 'walk':
      return { action: 'walk', offset: [a.left, 0, a.forward] }
    case 'look':
      return { action: 'look', gaze: { yaw: radians(a.yaw), pitch: radians(a.pitch) } }
    case 'point':
      return { action: 'point', ticks: hz, hand: a.hand }
    case 'bow':
      return { action: 'bow', lowerEyes: a.lowerEyes }
    case 'wait':
      return { action: 'wait', ticks: hz }
    case 'speak':
      return speech && { action: 'speak', voice: speech, ticks: hz }
    default:
      return null
  }
}

export class Controller {
  private run: Run
  private id: string
  private actor: ReturnType<typeof controls>
  private marks: Witness[] = []

  constructor(run: Run, depth: Projections, id: string) {
    this.run = run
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

  apply(choice: Decision, mode: Mode) {
    const { run, id, actor } = this
    const { world } = run
    const body = world.body(id)
    const packet = this.input(mode)
    if (packet.tick !== world.state.tick) throw Error('The experiment clock was not paused')
    const a = choice.action
    const request = translate(a, packet, body.yaw, choice.speech)
    const before = this.marks.at(-1)!
    this.marks = []
    if (body.active || body.queue.length) actor.cancel()
    const accepted =
      a.action === 'try'
        ? world.enqueue(id, { action: 'unsupported', capability: a.capability })
        : !!request && actor.attempt(request)
    if (choice.speech && a.action !== 'speak') world.say(id, choice.speech)
    const channel = run.channel(id)
    channel.pending = true
    while (body.active || body.queue.length) {
      if (world.state.tick - packet.tick >= 40 * hz) throw Error('Action exceeded fixture duration')
      run.step()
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
