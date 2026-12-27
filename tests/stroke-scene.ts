import { desktop, stone } from '../src/content/reach.ts'
import type { Item, Hand, StrokeCommand } from '../src/world/types.ts'
export function strokeScene(
  action: 'hand' | 'foot' | 'release',
  power = 0.5,
  side: Hand = 'right',
  kg = 0.15,
  opt: Partial<Item> = {},
) {
  const leg = action === 'foot',
    sign = side === 'left' ? 1 : -1
  const s = desktop()
  s.dynamics = s.momentum = s.lowReach = s.planted = s.interoception = true
  s.floor = { left: -2, near: 3, right: 2, far: -2 }
  s.people = [{ id: 'reader', x: 0, z: 0, yaw: 0 }]
  const at = { x: sign * (leg ? 0.105 : 0.18), y: leg ? 0 : 1.06, z: 0.415 }
  s.tables = action === 'hand' ? [{ x: 0, y: 0, z: 0.48, width: 1, height: at.y, depth: 0.28 }] : []
  const holding = action === 'release'
  s.items = [{ ...stone, kg, location: holding ? { owner: 'reader', hand: side } : { at }, ...opt }]
  const cmd: StrokeCommand = holding
    ? { action, side, power }
    : {
        action: 'strike',
        limb: action,
        power,
        side,
        toward: { ...at, y: at.y + (leg ? 0.03 : 0.046) },
      }
  return { setup: s, command: cmd }
}
