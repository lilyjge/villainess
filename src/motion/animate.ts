import { Quaternion, Vector3 } from 'three'
import { tau, weightShift, type Gait } from '../core/gait.ts'
import { clamp, ease, mix } from '../core/plan.ts'
import type { Work } from '../world/effort.ts'
import { crouch, type Posture } from '../world/posture.ts'
import { scaleOf } from '../core/body.ts'
import { fitPelvis, bindFoot, type Footing } from '../world/footing.ts'
import type { Inclination } from '../world/head.ts'
import type { bank, lag } from '../world/inertia.ts'
import type { protection } from '../world/brace.ts'
import type { Shape } from '../world/expression.ts'
import { gatherSleeve, surfaceGrip, precision, type Shaft } from './precision.ts'
import { Rig, rotation, v } from './rig.ts'

const up = v(0, 1, 0)
const lateral = v(1, 0, 0)
const sleeves = ['_L', '_R'] as const
const bell = (phase: number, duration: number) => Math.sin(Math.PI * clamp(phase / duration)) ** 1.6
type Pose = {
  bow: number
  hands: number
  glance: number
  eyes: number
  reach: number
  hold: number
  lift: number
  withdraw: number
}
type Arm = {
  cradle?: boolean
  guided?: boolean
  surface?: number
  shaft?: Shaft
  target: Vector3
  direction?: Vector3
  weight: number
  pinch: number
  point: boolean
}
export type Motion = Gait & {
  time: number
  carrying: boolean
  swing?: number
  feet?: Footing
  kick?: { side: '_L' | '_R'; x: number; z: number; lift: number; shift: number }
  work?: Work
  pose(): Pose
  headTurn(t: number, p: Pose): { drift: number; rest: number; aside: number; yaw: number }
  gripTarget?: { x: number; y: number; z: number }
  arms?: Partial<Record<'_L' | '_R', Arm>>
  sitting?: Posture
  bend?: number
  incline?: true
  gatherSleeves?: boolean
  meeting?: number
  guard?: ReturnType<typeof protection>
  bank?: ReturnType<typeof bank>
  lag?: ReturnType<typeof lag>
  face?: Shape
  aim?: { yaw: number; pitch: number; horizontal: number; vertical: number }
  head?: Inclination
  gaze?: { pitch: number; lower: number; speaking: boolean; articulation?: number }
}

// One time base feeds all pose channels. A saved motion can be revisited by
// evaluating the same state, independent of the camera or animation frame rate.
export function animate(r: Rig, a: Motion, offset = 0) {
  const t = a.time + offset,
    p = a.pose()
  const b = a.bend ?? 0
  const flexion = crouch(b, a.incline)
  r.drape.pose(r.pieces, a.sitting, b)
  const lean = a.sitting?.lean ?? 0
  const back = (a.guard?.back ?? 0) - (a.bank?.pitch ?? 0),
    roll = (a.guard?.roll ?? 0) + (a.bank?.roll ?? 0)
  const fabric = a.lag
  const walk = a.motion,
    phase = a.stride,
    shift = weightShift(phase, walk)
  const { sway } = shift
  const turn = clamp(a.turn / 4, -1, 1)
  const breath =
    (Math.sin(t * 1.83 + (a.work?.phase ?? 0)) * 0.77 + Math.sin(t * 2.94) * 0.23) *
    (1 + 0.3 * (a.work?.air ?? 0))
  const { drift, rest, aside, yaw } = a.headTurn(t, p)
  r.group.scale.setScalar(scaleOf(a))
  r.group.position.set(a.x, 0, a.z)
  r.group.rotation.y = a.yaw
  // Lateral transfer onto the support foot. A small knee bend absorbs footfall.
  const hipX = shift.side + 0.005 * drift * (1 - walk)
  const hipY = -shift.drop - 0.018 * p.bow - 0.005 * p.reach
  const { counter } = shift
  const feet =
    a.feet && !a.sitting
      ? { _L: bindFoot(a, a.feet, 'left'), _R: bindFoot(a, a.feet, 'right') }
      : undefined
  if (feet && a.kick)
    Object.assign(feet[a.kick.side], { x: a.kick.x, z: a.kick.z, lift: a.kick.lift })
  const hipRotation = rotation(flexion.hip + 0.054 * p.bow, -counter + 0.015 * drift, -hipX * 0.78)
  const push = a.kick ? (a.kick.side === '_L' ? -1 : 1) * 0.054 * a.kick.shift : 0
  const sockets = feet
    ? sleeves.map((key) => {
        const foot = feet[key]
        const thigh = r.origin('Thigh' + key),
          shin = r.origin('Shin' + key),
          ankle = r.origin('Foot' + key)
        const socket = thigh
          .clone()
          .sub(r.origin('Hips'))
          .applyQuaternion(hipRotation)
          .add(r.origin('Hips'))
        const length = thigh.distanceTo(shin) + shin.distanceTo(ankle) - 0.0004
        return { foot, socket, length, ankle: ankle.y }
      })
    : []
  const { lateral, fore, sink } = fitPelvis(sockets, hipX, hipY, -0.044 * p.bow, push)
  r.hip(
    v(
      lateral,
      hipY - sink - (a.sitting?.drop ?? flexion.drop),
      fore - (a.sitting?.back ?? flexion.back),
    ),
    hipRotation,
  )
  // Share a large sideways look with the trunk while walking. The head
  // still has an absolute aim. A carried load keeps its usual posture.
  const turnOfHead = a.aim?.yaw ?? 0
  const twist =
    a.feet && !a.carrying
      ? Math.sign(turnOfHead) * 0.215 * ease((Math.abs(turnOfHead) - 0.94) / 0.32) * walk
      : 0
  r.rotate(
    'Spine',
    flexion.spine + lean - back * 0.55 + 0.218 * p.bow + 0.009 * breath + 0.04 * p.reach,
    0.012 * drift - 0.055 * p.glance + 0.45 * twist,
    hipX * 0.48 + roll * 0.55,
  )
  const chest = rotation(
    flexion.chest + lean - back + 0.385 * p.bow + shift.pitch - 0.009 * breath + 0.079 * p.reach,
    counter * 0.9 - 0.13 * p.glance + 0.016 * drift + 0.105 * p.reach + twist,
    (fabric ? 0 : 0.024 * turn) + 0.014 * drift + roll,
  )
  r.orient('Chest', chest)
  const cue = a.head
  // Rig rotations are absolute in body space. The neck follows part
  // of the movement and the head carries the full rotation in aim space.
  r.rotate(
    'Neck',
    flexion.neck -
      back * 0.85 +
      lean * 0.51 +
      0.49 * p.bow +
      0.096 * p.reach +
      (cue?.pitch ?? 0) * 0.27 +
      0.22 * (a.aim?.pitch ?? 0),
    0.08 * turn -
      0.28 * p.glance +
      0.04 * drift -
      0.44 * aside +
      (cue?.yaw ?? 0) * 0.27 +
      0.4 * (turnOfHead - twist),
    0.015 * breath + 0.016 * turn + (cue?.roll ?? 0) * 0.27 + roll * 0.85,
  )
  const aim = rotation(
    0.645 * p.bow +
      (a.gaze ? a.gaze.pitch : -0.038 * p.glance + 0.28 * p.reach + 0.016 * breath + 0.015 * drift),
    yaw,
    a.gaze ? 0 : 0.017 * breath + 0.017 * drift + 0.052 * p.glance + 0.035 * rest,
  )
  if (cue) aim.multiply(rotation(cue.pitch, cue.yaw, cue.roll))
  if (a.guard) aim.multiply(rotation(a.guard.duck, a.guard.turn, a.guard.tip))
  r.orient('Head', aim)
  r.rotate(
    'Skirt',
    -0.016 * walk + 0.017 * p.bow + 0.56 * (fabric?.pitch ?? 0),
    (fabric ? 0.32 * fabric.twist : 0.064 * turn) - 0.022 * drift,
    -0.009 * sway * walk + 0.56 * (fabric?.roll ?? 0),
  )
  for (const suffix of sleeves) {
    const left = suffix === '_L',
      sign = left ? 1 : -1
    const u = (phase + (left ? 0 : Math.PI)) % tau
    const swing = clamp((u - Math.PI) / Math.PI)
    const lift = Math.sin(swing * Math.PI) ** 2
    // Stance translates backwards at the character's linear speed. The airborne
    // foot arches and passes the planted foot with a slightly pointed toe.
    const advance = u < Math.PI ? 0.209 - (0.418 * u) / Math.PI : mix(-0.209, 0.209, ease(swing))
    const ankle = r.origin('Foot' + suffix).clone()
    ankle.x += sign * walk * 0.014
    const foot = feet?.[suffix]
    if (foot) ankle.set(foot.x, ankle.y + foot.lift, foot.z)
    else {
      ankle.z += walk * advance
      ankle.y += walk * 0.069 * lift
    }
    r.solve(
      'Thigh' + suffix,
      'Shin' + suffix,
      'Foot' + suffix,
      ankle,
      v(sign * (0.044 + b * 0.155), 0, 1),
    )
    r.rotate(
      'Foot' + suffix,
      foot ? foot.roll : 0.225 * Math.sin(swing * tau) * lift * walk,
      foot ? foot.yaw : sign * 0.014 * walk,
      0,
    )
    r.rotate(
      'Toe' + suffix,
      foot ? foot.roll * 0.31 : 0.05 * lift * walk,
      foot ? foot.yaw : sign * 0.014 * walk,
      0,
    )
    const leg = a.kick?.side === suffix ? a.kick : undefined
    const swingHem = leg ? clamp(leg.z + 0.023, 0, 0.36) : 0
    // The gait clock alone cannot tell whether the feet are travelling
    // backward or separating. Let each ankle carry its side of the robe.
    const independent = a.feet?.direct && foot ? foot : undefined
    const sweep = independent ? clamp(independent.z + 0.023, -0.23, 0.23) : advance * walk
    const spread = independent ? sign * clamp(sign * independent.x - 0.062, 0, 0.2) : 0
    r.rotate(
      'Hem' + suffix,
      -0.78 * sweep +
        0.014 * Math.sin(t * 1.9 + sign) +
        0.018 * p.bow -
        0.94 * swingHem +
        (fabric?.pitch ?? 0),
      fabric?.twist ?? 0.077 * turn,
      -0.025 * sway * walk + 0.75 * spread + (fabric?.roll ?? 0.009 * turn),
    )
    // The two weighted halves of the train rise as the planted foot reaches
    // its furthest point, keeping the cream lining above the paving.
    r.liftHem(
      'Hem' + suffix,
      sink +
        (fabric ? 0.24 * Math.hypot(fabric.pitch, fabric.roll) : 0) +
        (independent
          ? 0.005 * walk + 0.145 * Math.hypot(sweep, spread)
          : walk * (0.005 + 0.023 * (advance / 0.209) ** 2)) +
        0.24 * swingHem +
        0.35 * (leg?.lift ?? 0),
    )
    r.orient('Clavicle' + suffix, chest)
    const armStride = a.swing === undefined ? walk * sign * Math.cos(phase) : a.swing * sign
    arms(r, a, p, suffix, breath, armStride, turn, chest)
    r.rotate(
      'Earring' + suffix,
      0.057 * Math.sin(phase * 2 - 0.8) * walk + 0.05 * breath + 0.09 * p.bow,
      -0.64 * p.glance + 0.07 * drift - aside + (cue?.yaw ?? 0),
      -0.103 * turn - 0.07 * walk * Math.cos(phase - 0.58) + 0.025 * Math.sin(3 * t + sign),
    )
  }
  // Neural decisions never need to drive micro-movements such as breathing or blinking.
  const blink = Math.max(
    a.guard?.blink ?? 0,
    bell((t + 1.27) % 4.98, 0.188),
    bell((t + 3.58) % 7.68, 0.158),
  )
  const gaze = a.aim
    ? clamp(-a.aim.horizontal * 2.15, -0.85, 0.85)
    : 0.765 * p.eyes +
      0.11 * Math.sin(t * 0.94) -
      0.145 * turn +
      0.58 * aside +
      (cue?.yaw ?? 0) * 1.75
  r.expression('Blink', Math.max(blink, a.gaze ? a.gaze.lower * 0.83 : p.bow * 0.99))
  r.expression('LookRight', Math.max(gaze, 0))
  r.expression('LookLeft', Math.max(-gaze, 0))
  const down = a.gaze ? a.gaze.lower + 0.35 * a.gaze.pitch : 0.08 + 0.5 * p.reach + 0.18 * p.bow
  const vertical = a.aim ? clamp(a.aim.vertical * 2.1, -0.85, 0.87) : down - (cue?.pitch ?? 0) * 2.1
  r.expression('LookDown', vertical)
  r.expression('LookUp', a.aim ? -vertical : cue?.pitch ? cue.pitch * 2.1 - Math.max(0, down) : 0)
  const face = a.face
  const smile = 0.09 + 0.32 * p.bow
  const worry = face?.lift ?? 0
  const knit = face?.knit ?? 0
  r.expression('Smile', face ? mix(smile * (1 - worry - knit), 1, face.smile) : smile)
  r.expression('Angry', knit)
  r.expression('Worry', 0.47 * p.glance + worry)
  r.expression('Surprise', 0.41 * p.eyes + (face?.widen ?? 0) * (1 - blink))
  r.expression(
    'MouthOpen',
    a.gaze?.articulation ?? (a.gaze?.speaking ? 0.32 + 0.2 * Math.sin(21 * t) : 0.16 * p.eyes),
  )
  return r.world('Grip_R', r.grip)
}

function arms(
  r: Rig,
  a: Motion,
  p: Pose,
  suffix: (typeof sleeves)[number],
  breath: number,
  stride: number,
  turn: number,
  chest: Quaternion,
) {
  const sign = suffix === '_L' ? 1 : -1,
    right = sign < 0
  const palm = 'Hand' + suffix
  const control = a.arms?.[suffix]
  const carry = right && a.gripTarget ? p.hold : 0,
    reach = right && a.gripTarget ? p.reach : 0
  const fold = p.hands * (a.carrying && !a.arms ? 0.47 : 1)
  const shoulder = r.at('UpperArm' + suffix)
  // Long cuffs need space at the outside of the hip. Ease the moving
  // forearm inward and bend the elbow slightly on the forward swing.
  const balanced = a.swing !== undefined
  const wrist = (
    balanced
      ? v(
          sign * (0.115 + 0.005 * breath + 0.009 * Math.abs(turn)),
          -0.454 + 0.004 * breath + 0.017 * Math.max(0, -stride),
          0.084 - 0.012 * stride,
        )
      : v(sign * (0.177 + 0.004 * breath), -0.449 + 0.004 * breath, 0.078)
  )
    .applyAxisAngle(lateral, (balanced ? 0.25 : 0.225) * stride)
    .applyQuaternion(chest)
    .add(shoulder)
  const folded = v(sign * 0.076, 1.161 - 0.009 * sign, 0.246 - 0.018 * sign)
    .sub(r.origin('Chest'))
    .applyQuaternion(chest)
    .add(r.at('Chest'))
  if (a.sitting) folded.y += 0.03 * a.sitting.weight
  wrist.lerp(folded, fold)
  if (a.bend && control) {
    const arc = Math.sin(Math.PI * control.weight) * ease(a.bend / 0.29)
    wrist.x += sign * arc * 0.29
    wrist.z += arc * 0.135
    wrist.y += arc * 0.13
  }
  const contact = control?.surface ?? 0
  const gatherUp = ease(contact / 0.43)
  const fingerAxis = r
    .origin('Grip' + suffix)
    .clone()
    .sub(r.origin(palm))
  const fit = control?.shaft ? precision(r, suffix, sign, control.shaft, fingerAxis) : undefined
  const hold = carry + (1 - carry) * reach
  const handTurn = balanced ? rotation(0.15 * stride, sign * 0.085, -sign * 0.12) : new Quaternion()
  if (fold > 0) {
    // The back of each hand turns toward the viewer. The right rests over
    // the left, leaving an offset equal to the depth of the finger pads.
    const knuckles = r
      .origin('Middle' + suffix)
      .clone()
      .sub(r.origin(palm))
      .normalize()
    const thumb = r
      .origin('Index' + suffix)
      .clone()
      .sub(r.origin('Little' + suffix))
    const normal = thumb.cross(knuckles).normalize().multiplyScalar(sign)
    const aim = v(-sign * 0.91, right ? -0.48 : -0.32, right ? -0.045 : 0.058).normalize()
    const bend = new Quaternion().setFromUnitVectors(knuckles, aim)
    normal.applyQuaternion(bend)
    const back = v(0, right ? 0.35 : -0.16, 1)
    back.addScaledVector(aim, -back.dot(aim)).normalize()
    const roll = Math.atan2(aim.dot(v().crossVectors(normal, back)), normal.dot(back))
    bend.premultiply(new Quaternion().setFromAxisAngle(aim, roll))
    handTurn.slerp(bend, fold)
  }
  if (hold)
    handTurn.slerp(
      new Quaternion().setFromUnitVectors(
        fingerAxis.clone().normalize(),
        v(-0.051, -0.636, 0.77).normalize(),
      ),
      hold,
    )
  if (right && hold > 0 && a.gripTarget) {
    const hook = a.gripTarget
    const handle = v(-0.224, 1.004, 0.354 - 0.042 * stride)
    const pickup = v(hook.x - a.x, hook.y, hook.z - a.z).applyAxisAngle(up, -a.yaw)
    handle.lerp(pickup, reach)
    handle.y += 0.049 * p.lift
    handle.z -= 0.058 * p.withdraw
    wrist.lerp(handle.sub(fingerAxis.applyQuaternion(handTurn)), hold)
  }
  if (control) {
    // Rotate the bind-pose pinch axis before solving for the wrist. The
    // attachment stays on the actual finger pads for either hand.
    const dir =
      control.direction ??
      (control.point ? v(sign, 0.15, 0.05) : control.target.clone().sub(shoulder))
    // A targeted point aligns the index finger itself. Its extended
    // fingertip is farther from the wrist than the pinch attachment.
    const axis = control.direction
      ? r
          .origin('IndexTip' + suffix)
          .clone()
          .sub(r.origin('Index' + suffix))
      : fingerAxis.clone()
    const offset = control.direction
      ? r
          .origin('IndexTip' + suffix)
          .clone()
          .addScaledVector(axis, 0.92)
          .sub(r.origin(palm))
      : fingerAxis.clone()
    const turn = new Quaternion().setFromUnitVectors(axis.normalize(), dir.normalize())
    if (contact)
      turn.slerp(
        surfaceGrip(r, suffix, fingerAxis, control.target.clone().sub(shoulder), sign),
        gatherUp,
      )
    if (fit) turn.slerp(fit.wrist, control.shaft!.weight)
    if (a.meeting) {
      // Tip both sets of fingers inward with room for the cuffs. Rotate
      // about the vertical so a precision grip stays centred on a shaft.
      const grip = offset.clone().applyQuaternion(turn)
      const radius = Math.max(0.0001, Math.hypot(grip.x, grip.z))
      const limit = Math.asin(clamp((sign * control.target.x - 0.089) / radius, -0.945, 0))
      const adjust = Math.min(0, limit - sign * Math.atan2(grip.x, grip.z))
      turn.premultiply(rotation(0, sign * adjust * a.meeting, 0))
    }
    wrist.lerp(control.target.clone().sub(offset.applyQuaternion(turn)), control.weight)
    // Interpolate through a palm-down ready position. Otherwise a small
    // change in aim can flip the shortest wrist rotation by half a turn.
    if (a.gatherSleeves && contact && control.weight < 1) {
      const ready = surfaceGrip(r, suffix, fingerAxis, v(0, -0.16, 0.345), sign)
      handTurn.slerp(ready, ease(control.weight / 0.54))
      handTurn.slerp(turn, ease((control.weight - 0.16) / 0.84))
    } else handTurn.slerp(turn, control.weight)
  }
  // A guided grip already follows a swept path. Keep the lifted cuff
  // and elbow pose without applying a second arc to the wrist.
  const lifted =
    a.gatherSleeves && contact && control
      ? gatherSleeve(
          r,
          suffix,
          sign,
          shoulder,
          control.guided ? wrist.clone() : wrist,
          control.target,
          contact,
        )
      : undefined
  if (contact && !lifted && !control?.guided) {
    // Keep the older gesture for recordings made with the original hand.
    const arch = Math.sin(contact * Math.PI)
    wrist.y += 0.242 * arch * (1 - contact)
    wrist.z -= 0.119 * arch
  }
  const bend = Math.max(fold, hold, control?.weight ?? 0)
  const pole = new Vector3(
    sign * (mix(-0.16, 0.69, bend) + 0.85 * (a.bend ?? 0)),
    mix(-0.1, -0.89, bend),
    mix(-1, -0.51, bend) + 2.25 * (a.bend ?? 0),
  )
  // A free hand rests outside the knee. Blend the elbow plane too, to
  // avoid a one-frame jump as the hands return to the standing pose.
  if (a.bend && control?.cradle) pole.lerp(v(1.47 * sign, -0.52, -0.32), ease(a.bend / 0.34))
  if (contact) {
    pole.lerp(v(sign, lifted?.elbow ?? 0.86, -0.1), contact)
    pole.x += sign * 0.84 * Math.sin(contact * Math.PI)
  }
  r.solve('UpperArm' + suffix, 'Forearm' + suffix, palm, wrist, pole)
  r.orient(palm, handTurn)
  // Turn the hanging lining out as the wrist approaches a low support.
  const gather = a.bend
    ? ease((0.49 - wrist.y) / 0.333) +
      0.23 * ease(a.bend / 0.28) * ease((wrist.y - 0.48) / 0.18) * ease((1.03 - wrist.y) / 0.18)
    : 0
  const cuff = rotation(
    0.115 * stride - 0.064 * bend + 0.019 * breath + 0.56 * gather,
    -1.09 * sign * fold * (1 - (control?.weight ?? 0)) + 0.11 * turn,
    (1.39 * gather + 0.125 * (a.bend ?? 0)) * sign +
      (0.045 + 0.74 * (a.sitting?.weight ?? 0)) * sign * fold +
      0.06 * turn +
      0.021 * Math.sin(a.time * 1.6 + sign),
  )
  if (contact) cuff.slerp(lifted?.cuff ?? rotation(0.94, -sign * 0.98, -sign * 0.47), gatherUp)
  if (a.meeting) cuff.slerp(rotation(0.027, -sign * 1.062, sign * 0.043), ease(a.meeting / 0.66))
  r.orient('Cuff' + suffix, cuff)
  const pinch = Math.max(
    control?.pinch ?? Math.max(carry, fold * 0.16),
    0.9 * ease((contact - 0.5) / 0.5),
  )
  r.expression('Pinch' + suffix, fit ? mix(pinch, fit.pinch, control!.shaft!.weight) : pinch)
  if (fit) fit.close(handTurn)
  else if (a.arms) {
    for (const part of ['Thumb', 'ThumbTip', 'Index', 'IndexTip']) r.inherit(part + suffix)
    // Reset the pointing pose as well as applying it. Seeking a recording
    // should give identical fingers from either side of a gesture.
    const curl = control?.point
      ? control.weight
      : balanced
        ? (1 - fold) * (1 - (control?.weight ?? 0)) * (0.12 + 0.035 * stride)
        : 0
    for (const finger of ['Middle', 'Ring', 'Little']) {
      r.orient(finger + suffix, handTurn.clone().multiply(rotation(0, 0, -sign * 0.9 * curl)))
      r.orient(
        finger + 'Tip' + suffix,
        handTurn.clone().multiply(rotation(0, 0, -sign * 1.8 * curl)),
      )
    }
  }
}
