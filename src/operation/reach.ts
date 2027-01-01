// This skill can be used with any body accepting the ordinary public
// commands. All three modes use the same phase times and the same image.
import { arm } from '../physical/skills.ts'
import { closeHand } from '../physical/hand.ts'
import type { Input } from '../physical/operator.ts'
import { add, type Side, type Vec } from '../physical/schema.ts'
import type { Personal } from '../physical/senses.ts'
import type { UV } from '../perception/projection.ts'
import { viewRay, type Patch } from './vision.ts'

export type Mode = 'joint' | 'wrist' | 'pixel'
export type Order = { after: number; input: Input }
export const levels: Mode[] = ['joint', 'wrist', 'pixel']
type Aim = Pick<Patch, 'uv' | 'frame'> & Partial<Pick<Patch, 'estimate'>>
function gestures(mode: Mode, mark: Aim, side: Side, shift: Vec) {
  const plan: Order[] = []
  // Delay is measured from the beginning of the approach. Direct joint
  // commands compute the same two-link solution here, outside the body.
  const joints = (after: number, angles: Record<string, number>, fade: number) => {
    for (const [key, value] of Object.entries(angles))
      plan.push({
        after,
        input: {
          kind: 'joint',
          joint: key + '_' + side,
          mode: 'position',
          value,
          fade,
          duration: 375 - after,
        },
      })
  }
  const aim = (after: number, offset: Vec, fade: number) => {
    const common = { fade, side, duration: 375 - after }
    offset = add(offset, shift)
    if (mode === 'pixel') {
      plan.push({
        after,
        input: { ...common, kind: 'pixel', frame: mark.frame, uv: mark.uv, offset },
      })
      return
    }
    if (!mark.estimate) throw Error('Missing visual distance estimate')
    const wrist = add(mark.estimate, offset)
    if (mode === 'joint') joints(after, arm(side, wrist), fade)
    else plan.push({ after, input: { ...common, kind: 'reach', wrist } })
  }
  const grip = (after: number, strength: number, fade: number) => {
    if (mode === 'joint') joints(after, closeHand(strength), fade)
    else plan.push({ after, input: { kind: 'grip', side, strength, duration: 375 - after, fade } })
  }
  return { plan, aim, grip }
}

export function take(
  mode: Mode,
  mark: Aim,
  side: Side = mark.uv[0] < 0.5 ? 'L' : 'R',
  shift: Vec = [0, 0, 0],
  strength = 0.79,
) {
  const { plan, aim, grip } = gestures(mode, mark, side, shift)
  aim(0, [0, 0.2, -0.12], 52)
  aim(65, [0, 0.075, 0], 38)
  grip(119, strength, 21)
  aim(162, [0, 0.23, 0], 55)
  return plan
}

// A missed attempt can leave a fist hovering over the surface. Open it
// and retract it before taking another image. These commands use no hit
// or surface query. Both coordinated interfaces use an ordinary wrist
// request for this movement away from the target.
export function withdraw(mode: Mode, side: Side) {
  const estimate: Vec = [side === 'R' ? -0.27 : 0.27, 1.24, 0.18]
  const { plan, aim, grip } = gestures(
    mode === 'joint' ? 'joint' : 'wrist',
    { estimate, frame: 0, uv: [0.5, 0.5] },
    side,
    [0, 0, 0],
  )
  grip(0, 0, 17)
  aim(18, [0, 0, 0], 54)
  return plan
}

// Choose a new spot in the lower centre of the current view. As when
// grasping, two modes estimate a plane and one uses the exposed surface.
export function put(mode: Mode, person: Personal, side: Side) {
  const frame = person.image?.frame
  if (frame === undefined || !person.body) return []
  const uv: UV = [side === 'R' ? 0.5625 : 0.4375, 0.88]
  const ray = viewRay(person, uv)
  if (ray.down < 0.1) return []
  const y = 1.02,
    d = (ray.height - y) / ray.down
  const estimate: Vec = [ray.left * d, y, ray.origin + ray.forward * d]
  const { plan, aim, grip } = gestures(mode, { frame, uv, estimate }, side, [0, 0, 0])
  grip(0, 0.79, 0)
  aim(0, [0, 0.26, 0], 58)
  aim(64, [0, 0.155, 0], 43)
  grip(116, 0, 20)
  aim(154, [0, 0.27, -0.045], 55)
  return plan
}

export function changed(before: Patch | null, after: Patch | null) {
  return (
    !!after &&
    (!before ||
      (after.frame > before.frame &&
        Math.hypot(after.uv[0] - before.uv[0], after.uv[1] - before.uv[1]) > 0.012))
  )
}
