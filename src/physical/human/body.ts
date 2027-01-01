import { sides, sign, type Person, type Side } from '../schema.ts'
import { hand } from './hand.ts'
import { leg, hipHeight } from './leg.ts'
import {
  ball,
  cap,
  compile,
  eyeSite,
  forward,
  hinge,
  kg,
  limbInertia,
  mass,
  x,
  y,
  z,
  type Link,
  type Strength,
} from './segments.ts'

export function adult(
  options: Omit<Person, 'anatomy' | 'balance' | 'fingers' | 'eyes' | 'tighten' | 'x' | 'z'> & {
    x?: number
    z?: number
  } = {},
): Person {
  return { x: 0, z: 0, ...options, anatomy: 'adult', balance: 'off', fingers: true, eyes: true }
}
const gaze: Strength = [0.032, 0.23, 0.005, 0.000045, 11]
function neck(): Link {
  const total = kg(mass.headNeck)
  return {
    name: 'Neck',
    at: [0, 216, 4],
    kg: 0.16 * total,
    shapes: [cap([0, 0, 0], [0, 76, 9], 43)],
    joints: [
      hinge('Neck', 'neckBend', 'Lower neck · flex', x, -36, 34, [22, 115, 6, 0.026, 6]),
      hinge('Neck', 'neckLean', 'Lower neck · tilt', z, -27, 27, [17, 105, 5, 0.022, 6]),
      hinge('Neck', 'look', 'Lower neck · turn', y, -41, 41, [19, 105, 5, 0.023, 7]),
    ],
    children: [
      {
        name: 'Head',
        at: [0, 83, 10],
        kg: 0.84 * total - 0.012,
        shapes: [
          cap([0, 69, -7], [0, 109, -8], 79, 6),
          ball([0, 69, 33], 60, 2),
          cap([-24, 18, 46], [24, 18, 46], 35, 1),
          ball([0, 55, 89], 14, 0.1),
        ],
        joints: [
          hinge('Neck', 'pitch', 'Upper neck · nod', x, -22, 16, [15, 85, 3.5, 0.016, 6]),
          hinge('Neck', 'tilt', 'Upper neck · tilt', z, -11, 11, [11, 72, 3, 0.014, 6]),
          hinge('Neck', 'atlas', 'Upper neck · turn', y, -37, 37, [14, 84, 3.4, 0.015, 7]),
        ],
        children: [
          {
            name: 'Eyes',
            at: eyeSite,
            kg: 0.012,
            shapes: [],
            joints: [
              hinge('Eyes', 'eyeYaw', 'Look left', y, -36, 36, gaze),
              hinge('Eyes', 'eyePitch', 'Look down', x, -26, 30, gaze),
            ],
          },
        ],
      },
    ],
  }
}

export const humerus = 290,
  radius = 246
function arm(side: Side): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  return {
    name: j('UpperArm'),
    at: [s * 26, 2, 3],
    kg: kg(mass.arm),
    inertia: limbInertia('arm', humerus),
    shapes: [
      cap([0, -3, 0], [0, -63, 0], 48),
      cap([0, -64, 0], [0, -161, 2], 41),
      cap([0, -148, 0], [0, -276, 0], 33),
    ],
    adjoining: [j('Collar')],
    joints: [
      hinge(
        'Arm',
        j('shoulder'),
        'Shoulder flexion',
        forward,
        -46,
        124,
        [56, 365, 18, 0.055, 10],
        -4,
      ),
      hinge('Arm', j('spread'), 'Abduction', [0, 0, s], -26, 108, [51, 340, 17, 0.052, 10], 7),
      hinge('Arm', j('twist'), 'Internal rotation', [0, -s, 0], -82, 68, [25, 114, 5.7, 0.023, 11]),
    ],
    children: [
      {
        name: j('Forearm'),
        at: [0, -humerus, 0],
        kg: kg(mass.forearm),
        inertia: limbInertia('forearm', radius),
        shapes: [
          cap([0, -2, -3], [0, -86, 0], 33),
          cap([0, -86, 0], [0, -162, 0], 27),
          cap([0, -163, -4], [0, -231, -7], 19),
          cap([0, -165, 7], [0, -233, 10], 17),
        ],
        joints: [
          hinge(
            'Arm',
            j('elbow'),
            'Elbow flexion',
            [-1, 0, 0.048 * s],
            -3,
            146,
            [45, 235, 9, 0.034, 13],
            10,
          ),
          hinge(
            'Arm',
            j('pronate'),
            'Forearm pronation',
            [0, -s, 0],
            -86,
            81,
            [10, 53, 1.27, 0.007, 13],
          ),
        ],
        children: [hand(side, [0, -radius, 0])],
      },
    ],
  }
}
function shoulder(side: Side): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  return {
    name: j('Collar'),
    at: [s * 20, 169, 27],
    kg: kg(mass.trunk) * 0.015,
    shapes: [cap([21 * s, 2, -4], [118 * s, 11, -25], 19)],
    joints: [
      hinge(
        'Shoulder',
        j('protract'),
        'Clavicle protraction',
        [0, -s, 0],
        -16,
        23,
        [31, 215, 8, 0.031, 5],
      ),
      hinge(
        'Shoulder',
        j('shrug'),
        'Clavicle elevation',
        [0, 0, s],
        -8,
        23,
        [45, 291, 12, 0.04, 6],
      ),
    ],
    adjoining: ['Neck'],
    children: [
      {
        name: j('Scapula'),
        at: [s * 124, 13, -26],
        kg: kg(mass.trunk) * 0.018,
        shapes: [cap([-s * 15, -8, -30], [-s * 53, -75, -57], 23)],
        adjoining: ['Chest', 'Neck'],
        joints: [
          hinge(
            'Shoulder',
            j('scapula'),
            'Scapular upward rotation',
            [0, -0.15 * s, s],
            -8,
            46,
            [47, 281, 11, 0.04, 7],
          ),
          hinge(
            'Shoulder',
            j('scapTilt'),
            'Scapular posterior tilt',
            forward,
            -9,
            26,
            [29, 185, 7, 0.029, 6],
          ),
        ],
        children: [arm(side)],
      },
    ],
  }
}
export function skeleton(): Link {
  const trunk = kg(mass.trunk)
  return {
    name: 'Hips',
    at: [0, hipHeight, 0],
    kg: trunk * 0.308,
    shapes: [cap([-72, 25, -9], [72, 25, -9], 84, 4), cap([-65, 70, -6], [65, 70, -6], 80, 3)],
    joints: [],
    children: [
      ...sides.map(leg),
      {
        name: 'Spine',
        at: [0, 111, 0],
        kg: trunk * 0.216,
        // The pelvis already spans the lower abdomen. Taper the waist
        // above the hip crease so the groin can fold without forcing a
        // rigid overlap between the upper thigh and the first lumbar link.
        shapes: [
          cap([-40, 69, 0], [40, 69, 0], 74, 1, 'soft'),
          cap([-37, 102, -4], [37, 102, -4], 81, 1, 'soft'),
        ],
        joints: [
          hinge('Trunk', 'bend', 'Lumbar flexion', x, -23, 48, [138, 1210, 65, 0.16, 6]),
          hinge('Trunk', 'lean', 'Lumbar side bend', z, -22, 22, [106, 1100, 58, 0.15, 5]),
          hinge('Trunk', 'lumbarTurn', 'Lumbar rotation', y, -11, 11, [70, 545, 29, 0.083, 5]),
        ],
        children: [
          {
            name: 'Chest',
            at: [0, 164, 0],
            kg: trunk * 0.41,
            shapes: [
              cap([-45, 23, 0], [45, 23, 0], 89, 2),
              cap([-40, 106, 4], [40, 106, 4], 86, 3),
              cap([-67, 153, -6], [67, 153, -6], 55, 1),
            ],
            joints: [
              hinge('Trunk', 'chestBend', 'Thoracic flexion', x, -16, 30, [92, 705, 38, 0.105, 6]),
              hinge(
                'Trunk',
                'chestLean',
                'Thoracic side bend',
                z,
                -17,
                17,
                [88, 680, 34, 0.097, 6],
              ),
              hinge('Trunk', 'twist', 'Thoracic rotation', y, -32, 32, [83, 490, 25, 0.082, 7]),
            ],
            children: [neck(), ...sides.map(shoulder)],
          },
        ],
      },
    ],
  }
}

export const humanBody = (id: number, p: Person) => compile(id, p, skeleton())
