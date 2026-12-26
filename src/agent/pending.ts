import type { Projections } from '../perception/projection.ts'
import type { Run } from '../perception/run.ts'
import { orderOf } from '../world/sequence.ts'
import type { Active, Voice, Body } from '../world/types.ts'
import type { HeadRequest } from '../world/head.ts'
import type { Expression } from '../world/expression.ts'
import type { Ticket } from '../world/world.ts'
import { issue, type Decision, type Packet } from './controller.ts'

export type Volition = {
  action: Decision['action'] | { action: 'stop'; activity: string } | null
  speech: Voice | null
  face?: Expression | null
  head?: HeadRequest | null
  // Supplied by the local host from this person's inspected views only.
  recalledFrame?: number
}

export const activityRef = (a: Active | null) => (a ? 'activity:' + a.start : null)

export function ongoing(body: Body) {
  const order = orderOf(body)
  return order ? 'sequence:' + order.id : activityRef(body.active)
}

// No provider or wall clock in the body. The host returns the serial with
// a validated reply. Another decision cannot borrow the depth or the slot.
export class Pending {
  private run: Run
  private depth: Projections
  private id: string
  private serial = 0
  private coordinated: boolean
  private current?: {
    serial: number
    ticket: Ticket
    active: Active | null
    order?: number
    packet: Packet
    release: () => void
  }

  constructor(run: Run, depth: Projections, id: string, coordinated = false) {
    this.coordinated = coordinated
    this.run = run
    this.depth = depth
    this.id = id
  }
  get busy() {
    return !!this.current
  }
  begin(packet: Packet) {
    const { run, id } = this
    const channel = run.channel(id)
    if (channel.pending || this.current) throw Error('Decision already pending')
    if (packet.tick !== run.world.state.tick || channel.latest?.selected.tick !== packet.tick)
      throw Error('Expected a current decision')
    const frames = packet.targets.map((t) => t.frame)
    if (!frames.every((f) => packet.images.some((i) => i.frame === f)))
      throw Error('Missing requested frame')
    const release = this.depth.retain(id, frames)
    const serial = ++this.serial
    this.current = {
      serial,
      ticket: run.world.ticket(id),
      active: run.world.body(id).active,
      order: orderOf(run.world.body(id))?.id,
      packet,
      release,
    }
    channel.pending = true
    return serial
  }
  abort() {
    if (!this.current) return
    this.current.release()
    this.current = undefined
    this.run.channel(this.id).pending = false
  }
  // A refresh replaces the aim lease, never the life of the opening turn.
  refresh(serial: number, packet: Packet) {
    const c = this.current
    if (!c || c.serial !== serial || c.ticket.life !== this.run.world.state.life)
      throw Error('No matching decision')
    if (
      packet.tick !== this.run.world.state.tick ||
      packet.targets.length !== 1 ||
      packet.targets[0].frame !== this.run.channel(this.id).sight?.frame
    )
      throw Error('Expected current private frame')
    c.release()
    c.release = this.depth.retain(this.id, [packet.targets[0].frame])
    c.packet = packet
    c.active = this.run.world.body(this.id).active
    c.order = orderOf(this.run.world.body(this.id))?.id
  }

  // Only the baseline rejects a whole decision on a revision change. An
  // explicit stop is bound to a particular movement, even across contact.
  finish(serial: number, answer: Volition | null) {
    const { run, id, current } = this
    if (!current || serial !== current.serial) throw Error('No matching decision')
    const { world } = run
    try {
      if (current.ticket.life !== world.state.life) return { status: 'expired' } as const
      if (!answer) return { status: 'timeout' } as const
      const body = world.body(id)
      const a = answer.action
      if (answer.face) world.express(id, answer.face)
      if (answer.head) world.gesture(id, answer.head)
      const vocal = answer.speech && world.converse(id, answer.speech)
      const spoken = vocal === 'started'
      const result = (motion: 'none' | 'issued' | 'obsolete' | 'rejected') =>
        ({
          status: 'finished',
          spoken,
          motion,
          ...(vocal === 'waiting' ? { prepared: true } : {}),
        }) as const
      if (!a) return result('none')
      const sameSequence = current.order !== undefined && orderOf(body)?.id === current.order
      if (a.action === 'stop') {
        if (current.order !== undefined) {
          if (!sameSequence || a.activity !== ongoing(body)) return result('obsolete')
          world.cancel(id, true)
          return result('issued')
        }
        if (
          !body.active ||
          body.active !== current.active ||
          a.activity !== activityRef(body.active)
        )
          return result('obsolete')
        world.stopCurrent(id)
        return result('issued')
      }
      if (!sameSequence && (body.queue.length || (body.active && body.active !== current.active)))
        return result('obsolete')
      if ('frame' in a && !current.packet.targets.some((t) => t.frame === a.frame))
        return result('rejected')
      if (['speak', 'resume', 'discard', 'continue'].includes(a.action)) return result('rejected')
      // Resolve the aim before interrupting anything. A rejected surface
      // must leave ongoing work alone.
      const before = body.queue.length
      const accepted = issue(
        run,
        this.depth,
        id,
        current.packet,
        { action: a, speech: null },
        this.coordinated,
        answer.recalledFrame,
      )
      // An independent gaze leaves the old queue intact. A replacement
      // becomes authoritative only after every new aim has been verified.
      if (accepted && body.queue.length > before) world.replaceEarlier(id, before)
      return result(accepted ? 'issued' : 'rejected')
    } finally {
      this.abort()
    }
  }

  resolve(serial: number, answer: Decision) {
    const { run, id, current } = this
    if (!current || serial !== current.serial) throw Error('No matching decision')
    const { world } = run
    try {
      const ticket = current.ticket
      if (ticket.life !== world.state.life) return { accepted: false, stale: 'life' } as const
      const body = world.body(id)
      if (ticket.revision !== body.revision) return { accepted: false, stale: 'action' } as const
      if ('frame' in answer.action) {
        const { frame } = answer.action
        if (!current.packet.targets.some((t) => t.frame === frame))
          return { accepted: false, stale: null }
      }
      const act = answer.action.action
      if ((body.active || body.queue.length) && !['continue', 'resume', 'discard'].includes(act))
        world.cancel(id, true)
      return { accepted: issue(run, this.depth, id, current.packet, answer), stale: null }
    } finally {
      this.abort()
    }
  }
}
