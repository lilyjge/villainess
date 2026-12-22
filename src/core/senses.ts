import { angle, barriers, crosses, distance, hall, hook } from './plan.ts'
import type { Point } from './plan.ts'
import type { Actor } from './actor.ts'

type Landmark = { id: 'screen' | 'gate' | 'stand' | 'sachet'; x: number; y: number; z: number }
const screen: Landmark = { id: 'screen', x: hall.screen.x, y: 1.1, z: hall.screen.z }
const gate: Landmark = { id: 'gate', x: hall.arch.x, y: hall.arch.center, z: hall.arch.z }
const stand: Landmark = { id: 'stand', x: hall.stand.x, y: hall.stand.height, z: hall.stand.z }
const pouch: Landmark = { id: 'sachet', x: hook.x, y: hook.y - 0.15, z: hook.z }
const landmarks = [screen, gate, stand, pouch]

// An unprivileged observation for an external character controller. Use the
// physical screen and the actual circular opening, independent of camera cuts.
function canSee(from: Point, yaw: number, to: Landmark) {
  const range = distance(from, to)
  if (range > (to === pouch ? 7 : 15)) return false
  const bearing = angle(Math.atan2(to.x - from.x, to.z - from.z) - yaw)
  if (Math.abs(bearing) > Math.PI * 0.39) return false
  if (to !== screen && crosses(from, to, barriers.screen)) return false
  if (crosses(from, to, barriers.rooms)) return false
  for (let i = 0; i <= 4; i++) {
    const z = hall.end + hall.bay * i
    if (
      crosses(from, to, {
        left: hall.rail - 0.15,
        right: hall.rail + 0.15,
        far: z - 0.15,
        near: z + 0.15,
      })
    )
      return false
  }
  const { arch } = hall
  const t = (arch.z - from.z) / (to.z - from.z)
  if (t > 0 && t < 1) {
    const x = from.x + (to.x - from.x) * t
    const y = 1.578 + (to.y - 1.578) * t
    if (Math.hypot(x - arch.x, y - arch.center) > arch.radius) return false
  }
  return true
}

export function perceive(actor: Actor) {
  const { x, z, yaw, action, phase, carrying, time } = actor.state
  const facing = angle(yaw + actor.headTurn().yaw)
  const visible = landmarks
    .filter((item) => (!carrying || item !== pouch) && canSee(actor, facing, item))
    .map(({ id, x, z }) => ({ id, x, z, distance: distance(actor, { x, z }) }))
  return { x, z, yaw, facing, time, action, phase, carrying, visible }
}
