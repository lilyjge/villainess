import { Quaternion } from 'three'
import { clamp, mix } from '../core/plan.ts'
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
