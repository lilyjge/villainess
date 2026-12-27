import { inFront } from '../world/geometry.ts'
import { World } from '../world/world.ts'
import { Sensors } from '../perception/sensors.ts'
import type { Eyes } from '../perception/eyes.ts'
import type { Command, Hand, Setup } from '../world/types.ts'
import type { Cue, Self, Sight } from '../perception/evidence.ts'

export type Move =
  | { walk: [number, number] }
  | { turn: number }
  | { pitch: number }
  | { use: 'approach'; pixel: [number, number]; gap: number }
  | { use: 'reach' | 'place' | 'open' | 'close'; pixel: [number, number]; hand?: Hand }
export type Take = { start: number; end: number; command: Command }
const radians = Math.PI / 180
const actor = 'resident'

export function inhabit(setup: Setup, eyes: Eyes, previous: Take[] = []) {
  const world = new World(setup)
  const p = world.body(actor)
  // The direct operator pauses between actions. Touch and hearing still run every tick.
  const sensors = new Sensors(eyes.detailed)
  const cues: Cue[] = []
  let body: Self
  let sight: Sight
  const tape = structuredClone(previous)
  for (const { command, start, end } of tape) {
    if (start !== world.state.tick || end <= start || !world.enqueue(actor, command))
      throw Error('Invalid room recording')
    world.advance(end - start)
    if (p.active || p.queue.length) throw Error('Recording ended during movement')
  }
  eyes.arrange(world.state)
  function sense(cursor: number, capture: boolean) {
    for (const o of sensors.sample(world.state, p, world.events.slice(cursor), capture)) {
      if (o.sense === 'body') body = o
      else if (o.sense === 'sight') sight = o
      else cues.push(o)
    }
  }
  function see() {
    const { frame, png, width, height, tick } = sight
    return { frame, tick, png, width, height, body, cues: cues.splice(0) }
  }
  function resolve(move: Move): Command {
    if ('walk' in move && move.walk.length === 2 && move.walk.every(Number.isFinite)) {
      const [right, forward] = move.walk
      const { x, z } = inFront(p, -right, 0, forward)
      return { action: 'walk', to: { x, z } }
    }
    if ('turn' in move && Number.isFinite(move.turn))
      return { action: 'turn', yaw: p.yaw - move.turn * radians }
    if ('pitch' in move && Number.isFinite(move.pitch))
      return { action: 'look', gaze: { yaw: 0, pitch: move.pitch * radians } }
    if ('use' in move && ['approach', 'reach', 'place', 'open', 'close'].includes(move.use)) {
      const { frame, width, height } = sight
      const [x, y] = move.pixel
      if (!Number.isInteger(x) || !Number.isInteger(y)) throw Error('Expected integer pixels')
      const at = eyes.projections.at(actor, frame, [(x + 0.5) / width, (y + 0.5) / height])
      if (at && move.use === 'approach') {
        if (!Number.isFinite(move.gap) || move.gap < 0.4 || move.gap > 3)
          throw Error('Expected a gap of 0.4 to 3 metres')
        const { gap, facing } = eyes.projections.stance(actor, frame, p, at, move.gap)
        const yaw = facing ?? Math.atan2(at.x - p.x, at.z - p.z)
        if (Math.hypot(at.x - p.x, at.z - p.z) <= gap) return { action: 'turn', yaw }
        return {
          action: 'walk',
          to: { x: at.x - Math.sin(yaw) * gap, z: at.z - Math.cos(yaw) * gap },
        }
      }
      if (at && move.use !== 'approach') return { action: move.use, hand: move.hand ?? 'right', at }
    }
    throw Error('Invalid movement or no surface under pixel')
  }
  function act(move: Move) {
    const command = resolve(move)
    const start = world.state.tick
    if (!world.enqueue(actor, command)) throw Error('Rejected command')
    function step(capture = false) {
      const cursor = world.events.length
      world.step()
      sense(cursor, capture)
    }
    do {
      step()
    } while (p.active || p.queue.length)
    for (let i = 0; i < 24; i++) step(i === 23)
    tape.push({ start, end: world.state.tick, command })
    return see()
  }
  sense(world.events.length, true)
  return { see, act, tape }
}
