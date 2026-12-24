import type { Projections } from '../perception/projection.ts'
import type { Run } from '../perception/run.ts'
import type { Ticket } from '../world/world.ts'
import { issue, type Decision, type Packet } from './controller.ts'

// No provider or wall clock in the body. The host returns the serial with
// a validated reply. Another decision cannot borrow the depth or the slot.
export class Pending {
  private run: Run
  private depth: Projections
  private id: string
  private serial = 0
  private current?: { serial: number; ticket: Ticket; packet: Packet; release: () => void }

  constructor(run: Run, depth: Projections, id: string) {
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
    this.current = { serial, ticket: run.world.ticket(id), packet, release }
    channel.pending = true
    return serial
  }
  abort() {
    if (!this.current) return
    this.current.release()
    this.current = undefined
    this.run.channel(this.id).pending = false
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
