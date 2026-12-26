import { Quaternion, type Vector3 } from 'three'
import { clamp, ease, mix } from '../core/plan.ts'
import { Rig, v, rotation } from './rig.ts'

// A vertical shaft offers three opposing contact patches. The fit uses
// the exported mesh in millimetres, including the Pinch morph. Rotations
// are mirrored in actor space, independent of the wrist's world bearing.
export type Shaft = { diameter: number; weight: number }
export function precision(
  r: Rig,
  suffix: string,
  sign: number,
  shaft: Shaft,
  axis: ReturnType<typeof v>,
) {
  const f = clamp((shaft.diameter - 0.01) / 0.01)
  const forward = v(-sign * 0.32, -0.6, 0.81).normalize()
  const wrist = new Quaternion().setFromUnitVectors(axis.clone().normalize(), forward)
  wrist.premultiply(new Quaternion().setFromAxisAngle(forward, sign * 0.8))
  return {
    wrist,
    pinch: mix(0.933, 0.787, f),
    close(hand: Quaternion) {
      const finger = (part: string, x: number, z: number) => {
        const bend = (k: number) =>
          hand.clone().multiply(rotation(x * shaft.weight, 0, -sign * z * k * shaft.weight))
        r.orient(part + suffix, bend(1))
        r.orient(part + 'Tip' + suffix, bend(1.9))
      }
      finger('Thumb', mix(-0.049, -0.029, f), mix(0.004, 0.051, f))
      finger('Index', mix(-0.03, 0.046, f), mix(-0.024, -0.046, f))
      finger('Middle', mix(-0.086, -0.04, f), mix(0.111, 0.065, f) - 0.04 * f * (1 - f))
      finger('Ring', 0, 0.33)
      finger('Little', 0, 0.5)
    },
  }
}

function armSpan(rig: Rig, suffix: string) {
  const elbow = rig.origin('Forearm' + suffix)
  return (
    elbow.distanceTo(rig.origin('UpperArm' + suffix)) +
    elbow.distanceTo(rig.origin('Hand' + suffix))
  )
}

// Angle the fingertips down without asking the two-link arm to stretch.
// Roll the little finger away from a horizontal work surface.
export function surfaceGrip(
  rig: Rig,
  suffix: string,
  axis: ReturnType<typeof v>,
  delta: ReturnType<typeof v>,
  sign: number,
) {
  const span = armSpan(rig, suffix) - 0.0018
  const r = delta.length()
  const d = axis.length()
  const pitch = Math.atan2(-delta.y, Math.hypot(delta.x, delta.z))
  const limit = Math.acos(clamp((r * r + d * d - span * span) / Math.max(0.0001, 2 * r * d), -1, 1))
  const angle = clamp(0.76, pitch - limit, pitch + limit)
  const z = delta.clone().setY(0)
  if (z.lengthSq() < 1e-10) z.set(0, 0, 1)
  z.normalize().multiplyScalar(Math.cos(angle)).setY(-Math.sin(angle))
  const q = new Quaternion().setFromUnitVectors(axis.clone().normalize(), z)
  const upper = v(sign * 0.23, 0.3, -1)
    .applyQuaternion(q)
    .projectOnPlane(z)
    .normalize()
  const up = v(0, 1, 0).projectOnPlane(z).normalize()
  const roll = Math.atan2(upper.clone().cross(up).dot(z), upper.dot(up))
  return q.premultiply(new Quaternion().setFromAxisAngle(z, roll))
}

// A long, loose cuff hangs underneath a close reach. Turn the lining
// out and lift the elbow as the wrist travels over the surface. Adjust
// the wrist path before solving the arm. All distances are in metres.
export function gatherSleeve(
  rig: Rig,
  suffix: string,
  sign: number,
  shoulder: Vector3,
  wrist: Vector3,
  target: Vector3,
  contact: number,
) {
  const depth = ease((wrist.z - 0.24) / 0.235)
  const across = ease((-sign * target.x + 0.07) / 0.245)
  const high = ease((target.y - 1.15) / 0.18)
  const arch = Math.sin(contact * Math.PI)

  // Keep the fingertips clear as the palm rolls over. Maximise
  // clearance earlier than extension and reverse on the way out.
  const raise = 0.104 + 0.11 * across + 0.174 * high * (1 - across)
  wrist.y += raise * arch * (1 - contact) + 0.022 * across * Math.sqrt(Math.max(0, arch))
  wrist.z -= (0.098 + 0.019 * across + 0.029 * high * (1 - across)) * arch
  wrist.x += sign * 0.125 * across * arch

  // Reserve 8 mm at full extension for the fingers to remain curved.
  // The remaining span on this rig covers the whole 0.6 m leaning reach.
  const fingers = rig.origin('Grip' + suffix).distanceTo(rig.origin('Hand' + suffix))
  const span = armSpan(rig, suffix) + fingers - 0.008
  const strain = ease((target.distanceTo(shoulder) - span) / 0.078)
  wrist.y += 0.123 * strain * ease(contact / 0.7)
  wrist.z -= 0.105 * strain * ease(contact / 0.67)
  const lift = ease((wrist.z - 0.205) / 0.245)
  return {
    elbow: -0.38 + 1.3 * Math.max(across * 0.84, depth) + 0.24 * depth * across,
    cuff: rotation(0.085 + 0.955 * lift, -sign * (1.25 - 0.1 * lift), -sign * (0.08 + 0.29 * lift)),
  }
}
