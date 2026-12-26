import { Quaternion, type PerspectiveCamera } from 'three'
import { scaleOf } from '../core/body.ts'
import { sampleStroke } from '../core/motor.ts'
import { durations, hz } from '../core/gait.ts'
import { clamp, ease } from '../core/plan.ts'
import { carryOffset, together } from '../world/change.ts'
import { drivenFoot, footPhase, standing } from '../world/footing.ts'
import { recoveryTime, liftTicks, waistAim } from '../world/bend.ts'
import { posture, crouch } from '../world/posture.ts'
import { inclination, type Inclination } from '../world/head.ts'
import { bank, lag } from '../world/inertia.ts'
import { protection } from '../world/brace.ts'
import { faceAt } from '../world/expression.ts'
import { held, shaft, gripAnchor as anchor } from '../world/geometry.ts'
import {
  contactTick,
  slideTicks,
  handTicks,
  lowerOfferTicks,
  type Body,
  type Hand,
  type Item,
  type State,
} from '../world/types.ts'
import { animate, type Motion } from './animate.ts'
import { Rig, rotation, v } from './rig.ts'

const up = v(0, 1, 0)
const hands = ['left', 'right'] as const
const suffix = (hand: Hand) => (hand === 'left' ? '_L' : '_R')
const side = (hand: Hand) => (hand === 'left' ? 1 : -1)
const bell = (t: number, lead: number, release: number) =>
  ease(t / lead) * ease((1 - t) / (1 - release))

// Factor the same visual axis into skull motion and the eyes' remaining
// rotation. Pupil morphs and the private camera use that same rotation.
// Nods and shakes still have a small visible effect on the retinal image.
function coordinate(p: Body, nominal: number, bow: number, lower: number, cue?: Inclination) {
  if (!p.neck) return
  const pitch = p.neck.pitch + nominal - 0.76 * p.gaze.pitch
  const yaw = p.neck.yaw
  const skull = rotation(0.645 * bow + pitch, yaw)
  const line = rotation(0.645 * bow + nominal, p.gaze.yaw)
  if (cue) {
    const gesture = rotation(cue.pitch, cue.yaw, cue.roll)
    skull.multiply(gesture)
    line.multiply(gesture).multiply(counterturn(cue))
  }
  const eyes = skull
    .invert()
    .multiply(line)
    .multiply(rotation(0.24 * p.gaze.pitch + 0.18 * lower))
  const ray = v(0, 0, 1).applyQuaternion(eyes)
  const horizontal = Math.atan2(ray.x, ray.z)
  const vertical = Math.atan2(-ray.y, Math.hypot(ray.x, ray.z))
  return { pitch, yaw, eyes, horizontal, vertical }
}

const counterturn = (head: Inclination) =>
  rotation(head.pitch * 0.84, head.yaw * 0.84, head.roll * 0.18).invert()

// Pure pose at a saved tick. An attachment reads the authoritative grip, and
// drawing or seeking a frame never performs a second exchange.
export function poseBody(rig: Rig, s: State, p: Body) {
  const size = scaleOf(p)
  const time = s.tick / hz,
    recovery = p.recovery,
    a = recovery?.active ?? p.active,
    c = a?.command
  const age = a ? (recovery?.tick ?? s.tick) - a.start : 0
  const fade = recovery ? 1 - ease((s.tick - recovery.tick) / recoveryTime(p)) : 1
  const bowPhase = c?.action === 'bow' ? age / (durations.bow * hz) : 0
  const bow = bell(bowPhase, 0.42, 0.56) * fade
  const lower = c?.action === 'bow' && c.lowerEyes ? bell(bowPhase / 0.4, 0.38, 0.72) * fade : 0
  const sitting = p.support ? posture(p.support, size) : undefined
  const tabletop = !!(s.leanReach && c && waistAim(p, c))
  const bending = p.bend ? crouch(p.bend, a?.incline) : undefined
  const arms: Motion['arms'] = {}
  const stroke = a?.stroke
  const sw = stroke && sampleStroke(stroke, recovery?.tick ?? s.tick)
  const driveAt =
    stroke &&
    v(stroke.at.x - p.x, stroke.at.y, stroke.at.z - p.z)
      .applyAxisAngle(up, -p.yaw)
      .divideScalar(size)
  let kick: Motion['kick']
  if (sw && driveAt && c?.action === 'strike' && c.limb === 'foot') {
    kick = { side: suffix(c.side), ...drivenFoot(c.side, driveAt, sw, fade) }
  }
  let carrying = false,
    lean = 0
  for (const hand of hands) {
    const item = held(s, p, hand)
    carrying ||= !!item
    const key = suffix(hand)
    const offset = carryOffset(hand, sitting)
    const rest = v(offset.x, offset.y, offset.z)
    if (p.bend) {
      const b = p.bend
      rest.x += side(hand) * 0.038 * b
      rest.y -= 1.019 * b
      rest.z += 0.172 * b
      if (!item)
        arms[key] = { target: rest, weight: ease(b / 0.65), pinch: 0, point: false, cradle: true }
    }
    const diameter = item && shaft(item)
    if (item)
      arms[key] = {
        target: rest,
        weight: 1,
        cradle: !!p.bend,
        pinch: 1,
        point: false,
        shaft: diameter ? { diameter, weight: 1 } : undefined,
      }
    if (
      sw &&
      driveAt &&
      (c?.action === 'release' || (c?.action === 'strike' && c.limb === 'hand')) &&
      c.side === hand
    ) {
      const leaving = c.action === 'release'
      arms[key] = {
        target: driveAt,
        weight: leaving ? fade * (1 - sw.back) : sw.weight * fade,
        point: false,
        pinch: item ? 1 : 0,
        cradle: leaving,
      }
      continue
    }
    if (c?.action === 'switch') {
      const point = a?.change?.[hand]
      if (point && !item) {
        const grip = v(point.x - p.x, point.y, point.z - p.z)
          .applyAxisAngle(up, -p.yaw)
          .divideScalar(size)
        const close =
          fade * ease((hand === c.hand ? contactTick + 12 - age : age - contactTick + 12) / 12)
        arms[key] = {
          target: grip,
          weight: fade * together(age),
          point: false,
          pinch: close,
          shaft: a?.shaft ? { diameter: a.shaft, weight: close } : undefined,
        }
      }
      continue
    }
    if (!c || !('hand' in c) || c.hand !== hand) continue
    if (c.action === 'point') {
      if (!item) {
        const tip = a?.indication
        const local = (pnt: { x: number; y: number; z: number }) =>
          v(pnt.x - p.x, pnt.y, pnt.z - p.z)
            .applyAxisAngle(up, -p.yaw)
            .divideScalar(size)
        arms[key] = {
          target: tip
            ? local(tip)
            : v(side(hand) * 0.678, 1.36 - (sitting?.drop ?? 0), 0.115 - (sitting?.back ?? 0)),
          direction: tip && c.toward ? local(c.toward).sub(local(tip)).normalize() : undefined,
          weight: bell(age / c.ticks, 0.28, 0.72) * fade,
          pinch: 0,
          point: true,
        }
      }
      continue
    }
    const duration = handTicks(c, a!)
    const withdraw =
      c.action === 'slide'
        ? duration - contactTick - slideTicks
        : c.action === 'open' || c.action === 'close'
          ? 25
          : c.action !== 'offer'
            ? a?.bend
              ? liftTicks
              : 44
            : lowerOfferTicks
    const reach = fade * ease(age / (contactTick - 5)) * ease((duration - age) / withdraw)
    const at = a?.contactAt ?? c.at
    const goal = v(at.x, at.y, at.z)
    if (c.action === 'place') {
      const grip = a?.grip ?? (item ? anchor(item) : null)
      if (grip) goal.add(v(grip.x, grip.y, grip.z))
    }
    goal
      .sub(v(p.x, 0, p.z))
      .applyAxisAngle(up, -p.yaw)
      .divideScalar(size)
    // Clear a rim on the approach and lift, with no change at the exact grip.
    goal.y += 0.12 * Math.sin(reach * Math.PI)
    if (bending && !a?.incline) {
      const arc = Math.sin(reach * Math.PI)
      goal.x += 0.12 * side(hand) * arc
      goal.z += 0.1 * arc
    }
    const target = item ? rest.lerp(goal, reach) : goal
    lean = Math.max(lean, reach * clamp((goal.z + (sitting?.back ?? 0) - 0.29) * 6))
    const width = diameter ?? a?.shaft
    const grasping = c.action === 'reach' || c.action === 'accept'
    const closing = grasping
      ? ease((age - contactTick) / 10)
      : item
        ? 1
        : 1 - ease(((recovery?.tick ?? s.tick) - (a?.released ?? a!.start + contactTick)) / 12)
    arms[key] = {
      target,
      surface: tabletop ? reach : undefined,
      weight: item ? 1 : reach,
      pinch: item ? 1 : 0,
      point: false,
      shaft: width && closing > 0 ? { diameter: width, weight: closing } : undefined,
    }
  }
  // Resolve the sim's last achieved grip even when a higher layer
  // blocked a motion, an action was cancelled or time was scrubbed.
  if (p.steady)
    for (const hand of hands) {
      const at = p.steady[hand]
      if (!at) continue
      const target = v(at.x - p.x, at.y, at.z - p.z)
        .applyAxisAngle(up, -p.yaw)
        .divideScalar(size)
      arms[suffix(hand)] = {
        ...arms[suffix(hand)],
        target,
        weight: 1,
        pinch: 1,
        point: false,
        guided: !!s.loadDynamics,
      }
    }
  if (size !== 1) for (const arm of Object.values(arms)) if (arm?.shaft) arm.shaft.diameter /= size
  // A short onset, changing syllable rhythm and a closed mouth at the end.
  // These curves are evaluated from the original tick even after a seek.
  const ageSeconds = (s.tick - (p.speechFrom ?? s.tick)) / hz
  const tailSeconds = ((p.speechUntil ?? s.tick) - s.tick) / hz
  const envelope = s.responsive ? ease(ageSeconds * 8) * ease(tailSeconds * 8) : 0
  const syllable = 0.5 - 0.5 * Math.cos(ageSeconds * 28 + 1.64 * Math.sin(ageSeconds * 6.3))
  const accent = 0.61 + 0.39 * Math.sin(ageSeconds * 7.8)
  const articulation = s.responsive ? envelope * (0.05 + 0.61 * syllable * accent) : undefined
  const nod = 0.033 * envelope * Math.sin(ageSeconds * 6.5)
  const head = p.head
    ? inclination(p.head, s.tick, p.gaze.pitch * 0.76 + 0.645 * bow + nod, p.gaze.yaw)
    : undefined
  const nominal = bending
    ? Math.max(bending.neck * 0.94, p.gaze.pitch * 0.76 + nod)
    : p.gaze.pitch * 0.76 + nod
  const aim = coordinate(p, nominal, bow, lower, head)
  const motion: Motion = {
    aim,
    head,
    x: p.x,
    z: p.z,
    bodyScale: p.bodyScale,
    yaw: p.yaw,
    motion: p.motion,
    swing: p.carriage?.swing,
    feet: p.feet ?? (kick ? standing(p) : undefined),
    kick,
    work: p.work,
    stride: p.feet ? footPhase(p.feet) : p.stride,
    turn: p.turn,
    time,
    carrying,
    arms,
    sitting,
    bend: p.bend,
    incline: a?.incline,
    gatherSleeves: s.gatherSleeves,
    meeting: a?.change ? fade * together(age) : undefined,
    guard: protection(p),
    bank: bank(p),
    lag: lag(p),
    face: p.expression ? faceAt(p.expression, s.tick) : undefined,
    gaze: {
      pitch: aim?.pitch ?? nominal,
      lower,
      speaking: c?.action === 'speak' || (p.speechUntil ?? 0) > s.tick,
      articulation,
    },
    pose: () => ({
      bow,
      // Part the sleeves when peering straight down into the working area.
      hands:
        (p.carriage ? 1 - ease(p.carriage.release) : 1 - p.motion) *
        (s.lowReach ? 1 - ease(Math.max((p.gaze.pitch - 0.78) / 0.35, (p.bend ?? 0) / 0.38)) : 1),
      glance: 0,
      eyes: 0,
      reach: tabletop ? 0 : lean * (1 - ease((p.bend ?? 0) / 0.13)),
      hold: 0,
      lift: 0,
      withdraw: 0,
    }),
    headTurn: (t) => ({
      yaw: aim?.yaw ?? p.gaze.yaw,
      drift: s.responsive
        ? (1 - p.motion) * (1 - lean) * (0.49 * Math.sin(0.91 * t) + 0.21 * Math.sin(1.53 * t))
        : 0,
      rest: 0,
      aside: 0,
    }),
  }
  animate(rig, motion, s.westRooms ? s.people.indexOf(p) * 1.831 : 0)
  return { lower, head, eyes: aim?.eyes }
}

export function itemBase(item: Item, rigs: Map<string, Rig>, items?: Item[]): ReturnType<typeof v> {
  const l = item.location
  if ('at' in l) return v(l.at.x, l.at.y, l.at.z)
  if (l.loadOffset) {
    const root = items?.find(
      ({ location: b }) =>
        'owner' in b && b.owner === l.owner && b.hand === l.hand && !b.loadOffset,
    )
    if (!root) throw Error('Missing held support')
    const d = l.loadOffset
    return itemBase(root, rigs, items).add(v(d.x, d.y, d.z))
  }
  const grip = anchor(item)
  return rigs
    .get(l.owner)!
    .world('Grip' + suffix(l.hand), v())
    .sub(v(grip.x, grip.y, grip.z))
}

// In the neutral GLB the mid-eye is at (0, 1.596, 0.105). Follow the
// animated head bone and add the part of pitch carried by the eyes.
export function lookFromEyes(
  camera: PerspectiveCamera,
  rig: Rig,
  p: Body,
  lower: number,
  head?: Inclination,
  eyes?: Quaternion,
) {
  const q = new Quaternion()
  camera.position.copy(rig.socket('Head', v(0, 0.076, 0.089), q))
  // The eyes counter a head gesture, leaving a little retinal motion.
  // A deliberate change of gaze still carries the camera through its full arc.
  if (eyes) q.multiply(eyes)
  else {
    if (head) q.multiply(counterturn(head))
    q.multiply(rotation(p.gaze.pitch * 0.24 + 0.18 * lower))
  }
  camera.quaternion.copy(q).multiply(rotation(0, Math.PI))
  camera.updateMatrixWorld()
}
