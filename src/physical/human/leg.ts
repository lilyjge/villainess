import { sign, type Side, type Vec } from '../schema.ts'
import { ball, cap, hinge, kg, limbInertia, mass, rad, x, forward, type Link } from './segments.ts'

export const thigh = 420,
  shin = 405,
  ankle = 75
const stance = 3
const shinAngle = Math.asin((thigh * Math.sin(stance * rad)) / shin) / rad
export const hipHeight = ankle + thigh * Math.cos(stance * rad) + shin * Math.cos(shinAngle * rad)

// Medial to lateral, neutral MTP centres, bone lengths and pad radii.
// The hallux is biphalangeal. The shorter lateral rays start further back.
export const toes = [
  { name: 'Hallux', x: -34, z: 122, lengths: [31, 25], r: 11.9, share: 0.044 },
  { name: 'Second', x: -11.5, z: 121, lengths: [24, 13, 16], r: 9.5, share: 0.023 },
  { name: 'Third', x: 8, z: 116, lengths: [22, 12, 15], r: 8.8, share: 0.021 },
  { name: 'Fourth', x: 26, z: 110, lengths: [20, 11, 14], r: 8.2, share: 0.018 },
  { name: 'Fifth', x: 42, z: 102, lengths: [17, 9, 13], r: 7.3, share: 0.014 },
] as const

function toe(side: Side, f: (typeof toes)[number], index = 0): Link {
  const s = sign(side),
    hallux = !index && f.name === 'Hallux',
    long = f.name === 'Hallux'
  const last = index === f.lengths.length - 1
  const name = f.name + (index === 0 ? '' : last ? 'Tip' : 'Mid')
  const length = f.lengths[index],
    r = f.r * (index === 0 ? 1 : last ? 0.89 : 0.91)
  const position: Vec =
    index === 0
      ? [s * f.x, -ankle + f.r + 1, f.z]
      : [0, -f.r * (index === 1 ? 0.09 : 0.02), f.lengths[index - 1]]
  const label = index === 0 ? 'MTP' : long ? 'IP' : last ? 'DIP' : 'PIP'
  const weight = long ? (last ? 0.4 : 0.6) : index === 0 ? 0.5 : last ? 0.22 : 0.28
  return {
    name: name + '_' + side,
    at: position,
    kg: kg(mass.foot) * f.share * weight,
    shapes: [cap([0, 0, r * 0.35], [0, 0, length - (last ? r : 0.5)], r, 1, 'sole')],
    joints: [
      hinge(
        'Foot',
        name.toLowerCase() + '_' + side,
        f.name + ' · ' + label + ' flex',
        x,
        index === 0 ? (hallux ? -68 : -48) : -7,
        index === 0 ? 32 : long ? 65 : last ? 35 : 53,
        hallux
          ? [11, 66, 1.7, 0.012, 8]
          : long
            ? [4, 15, 0.19, 0.00072, 10]
            : index === 0
              ? [2.5, 14, 0.16, 0.00054, 9]
              : [0.65, 3, 0.028, 0.000091, 11],
      ),
    ],
    adjoining: index === 1 ? ['Foot_' + side] : index === 2 ? [f.name + '_' + side] : [],
    children: last ? [] : [toe(side, f, index + 1)],
  }
}

function foot(side: Side): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  return {
    name: j('Foot'),
    at: [0, -shin, 0],
    kg: kg(mass.foot) * 0.88,
    shapes: [
      cap([-10 * s, -49, -37], [10 * s, -49, -37], 26, 2, 'sole'),
      cap([0, -26, -21], [0, -25, 7], 32, 2, 'sole'),
      cap([0, -25, 10], [3 * s, -43, 75], 27, 2, 'sole'),
      cap([20 * s, -52, 1], [29 * s, -56, 89], 18, 1, 'sole'),
      cap([-29 * s, -55, 102], [27 * s, -55, 92], 20, 2, 'sole'),
      ball([39 * s, -59, 89], 16, 0.5, 'sole'),
    ],
    joints: [
      hinge(
        'Ankle',
        j('ankle'),
        'Plantar flexion',
        x,
        -17,
        52,
        [136, 1620, 66, 0.084, 9],
        -shinAngle,
      ),
      hinge(
        'Ankle',
        j('ankleRoll'),
        'Inversion',
        [0.12, -0.28 * s, -s],
        -14,
        28,
        [47, 860, 41, 0.064, 7],
      ),
    ],
    children: toes.map((f) => toe(side, f)),
  }
}

export function leg(side: Side): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  return {
    name: j('Thigh'),
    at: [s * 91, 0, 0],
    kg: kg(mass.thigh),
    inertia: limbInertia('thigh', thigh),
    shapes: [
      cap([0, -41, -4], [-3 * s, -170, 5], 77),
      cap([-3 * s, -166, 4], [-6 * s, -308, 1], 63),
      cap([-6 * s, -291, 1], [0, -404, 0], 49),
      ball([0, -410, 21], 34),
    ],
    joints: [
      hinge('Hip', j('hip'), 'Flexion', forward, -18, 126, [184, 2160, 103, 0.19, 9], stance),
      hinge('Hip', j('hipRoll'), 'Abduction', [0, 0, s], -25, 46, [127, 1780, 84, 0.16, 8]),
      hinge('Hip', j('hipTurn'), 'Internal rotation', [0, -s, 0], -46, 37, [76, 690, 33, 0.083, 8]),
    ],
    children: [
      {
        name: j('Shin'),
        at: [0, -thigh, 0],
        kg: kg(mass.shin),
        inertia: limbInertia('shin', shin),
        shapes: [
          cap([0, -9, 0], [0, -79, -6], 44),
          cap([0, -79, -12], [2 * s, -190, -13], 48),
          cap([2 * s, -170, -9], [0, -306, -4], 35),
          cap([0, -292, -6], [0, -399, -6], 26),
        ],
        joints: [
          hinge(
            'Knee',
            j('knee'),
            'Flexion',
            x,
            -2,
            141,
            [176, 1950, 68, 0.16, 12],
            stance + shinAngle,
          ),
          hinge(
            'Knee',
            j('tibia'),
            'Tibial internal rotation',
            [0, -s, 0],
            -22,
            14,
            [23, 183, 5, 0.028, 6],
          ),
        ],
        children: [foot(side)],
      },
    ],
  }
}
