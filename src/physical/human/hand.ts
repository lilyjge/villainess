import { add, mul, sign, sub, type Side, type Vec } from '../schema.ts'
import { cap, forward, hinge, kg, mass, unit, x, type Link, type Strength } from './segments.ts'

export const rays = [
  {
    name: 'Index',
    base: [-2, -94, 27],
    lengths: [39, 24, 17],
    r: 8.6,
    share: 0.074,
    fan: 4,
    skew: 0.021,
  },
  {
    name: 'Middle',
    base: [0, -92, 8.5],
    lengths: [43, 26, 18],
    r: 8.8,
    share: 0.081,
    fan: 0,
    skew: 0,
  },
  {
    name: 'Ring',
    base: [-1, -88, -10],
    lengths: [40, 25, 17],
    r: 8.3,
    share: 0.069,
    fan: -3,
    skew: -0.018,
  },
  {
    name: 'Little',
    base: [-5, -79, -27],
    lengths: [32, 19, 15],
    r: 7.3,
    share: 0.048,
    fan: -7,
    skew: -0.055,
  },
] as const
export type Ray = (typeof rays)[number]
export const thumbBase: Vec = [-9, -25, 20]
export const thumbRay: Vec = unit([-0.13, -0.81, 0.57])
export const thumbLengths = [43, 30, 22] as const
export const sided = (side: Side, [x, y, z]: readonly number[]): Vec => [x * sign(side), y, z]
const portion = (share: number) => kg(mass.hand) * share

// The distal capsule ends one radius short of the pad surface. The nominal
// length of a terminal phalanx includes the rounded fingertip.
function phalanx(ray: Vec, length: number, r: number, tip = false) {
  return [cap(mul(ray, 1), mul(ray, length - (tip ? r : 1)), r, 1, 'pad')]
}
function finger(side: Side, f: Ray): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  const [a, b, c] = f.lengths,
    down: Vec = [0, -1, 0],
    { name, skew, r, share } = f
  const stem = name.toLowerCase()
  const base = sided(side, f.base)
  const mobile = name === 'Little' || name === 'Ring'
  const little = name === 'Little'
  const origin: Vec = [-1 * s, -25, little ? -24 : -6]
  const flex: Vec = [skew, s * skew * 0.26, -s]
  const distal: Vec = [skew * 0.55, 0, -s]
  const strength = little ? 0.66 : name === 'Ring' ? 0.85 : 1
  const proximal: Link = {
    name: j(name),
    at: mobile ? sub(base, origin) : base,
    kg: portion(0.53 * share),
    shapes: phalanx(down, a, r),
    adjoining: mobile ? [j('Hand')] : [],
    joints: [
      hinge(
        name,
        j(stem + 'Spread'),
        'MCP · toward thumb',
        forward,
        -17,
        17,
        [0.46 * strength, 2.8, 0.037, 0.00017, 12],
        f.fan,
      ),
      hinge(
        name,
        j(stem),
        'MCP · flex',
        flex,
        -26,
        91,
        [1.65 * strength, 6.4, 0.057, 0.00019, 14],
        little ? 12 : 7,
      ),
    ],
    children: [
      {
        name: j(name + 'Mid'),
        at: mul(down, a),
        kg: portion(0.29 * share),
        shapes: phalanx(down, b, r * 0.88),
        joints: [
          hinge(
            name,
            j(stem + 'PIP'),
            'PIP · flex',
            distal,
            -3,
            118,
            [0.98 * strength, 3.2, 0.026, 0.000075, 16],
            little ? 17 : 12,
          ),
        ],
        children: [
          {
            name: j(name + 'Tip'),
            at: mul(down, b),
            kg: portion(0.18 * share),
            shapes: phalanx(down, c, r * 0.8, true),
            joints: [
              hinge(
                name,
                j(stem + 'Tip'),
                'DIP · flex',
                distal,
                -10,
                78,
                [0.46 * strength, 1.34, 0.011, 0.000033, 17],
                little ? 11 : 8,
              ),
            ],
          },
        ],
      },
    ],
  }
  if (!mobile) return proximal
  // Mobile metacarpals cup the ulnar edge and angle it toward the thumb.
  const metacarpal = sub(base, origin)
  return {
    name: j(name + 'Ray'),
    at: origin,
    kg: portion(little ? 0.075 : 0.08),
    shapes: [
      cap([0, -4, 0], add(metacarpal, [0, 5, 0]), little ? 8 : 8.2, 2, 'pad'),
      cap([-s * 6, -8, 0], add(metacarpal, [-s * 6, 8, 0]), little ? 7.8 : 7.9, 1, 'pad'),
    ],
    joints: [
      hinge(
        'Palm',
        j(stem + 'Cup'),
        name + ' · cup',
        [-0.08, s * 0.27, -s],
        -3,
        little ? 23 : 12,
        [0.92, 5, 0.056, 0.00019, 8],
        little ? 5 : 2,
      ),
    ],
    children: [proximal],
  }
}

function thumb(side: Side): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  const ray = sided(side, thumbRay),
    [a, b, c] = thumbLengths
  return {
    name: j('ThumbRay'),
    at: sided(side, thumbBase),
    kg: portion(0.057),
    shapes: [cap(mul(ray, 5), mul(ray, a - 3), 10.5, 1, 'pad')],
    joints: [
      hinge(
        'Thumb',
        j('thumbOppose'),
        'CMC · opposition',
        [0, -s, -0.14 * s],
        -8,
        68,
        [1.22, 4.1, 0.045, 0.0002, 9],
        10,
      ),
      hinge(
        'Thumb',
        j('thumbLift'),
        'CMC · palmar abduction',
        [0, 0, -s],
        -12,
        43,
        [1.65, 5.6, 0.052, 0.00022, 10],
        7,
      ),
      hinge('Thumb', j('thumbBase'), 'CMC · flex', x, -16, 45, [1.95, 6.3, 0.059, 0.00023, 10], -3),
    ],
    children: [
      {
        name: j('Thumb'),
        at: mul(ray, a),
        kg: portion(0.032),
        shapes: phalanx(ray, b, 9.1),
        joints: [
          hinge(
            'Thumb',
            j('thumbSpread'),
            'MCP · abduction',
            [0, 0, -s],
            -9,
            10,
            [0.45, 2.4, 0.026, 0.000086, 8],
          ),
          hinge('Thumb', j('thumb'), 'MCP · flex', x, -9, 58, [1.45, 4.3, 0.035, 0.000094, 12], 8),
        ],
        children: [
          {
            name: j('ThumbTip'),
            at: mul(ray, b),
            kg: portion(0.021),
            shapes: phalanx(ray, c, 8.4, true),
            joints: [
              hinge(
                'Thumb',
                j('thumbTip'),
                'IP · flex',
                x,
                -15,
                79,
                [0.88, 2.3, 0.02, 0.000053, 14],
                9,
              ),
            ],
          },
        ],
      },
    ],
  }
}

const wristBend: Strength = [12, 49, 1.2, 0.006, 11]
const wristSide: Strength = [9, 44, 1.13, 0.006, 8]
export function hand(side: Side, at: Vec): Link {
  const s = sign(side),
    j = (name: string) => name + '_' + side
  return {
    name: j('Hand'),
    at,
    kg: portion(0.463),
    shapes: [
      cap([0, -10, -15], [0, -10, 15], 13, 2, 'pad'),
      cap([0, -24, 1], [0, -83, 7], 12.2, 3, 'pad'),
      cap([-s, -24, 17], [-2 * s, -85, 25], 11, 2.5, 'pad'),
      cap([-5 * s, -23, 12], [-8 * s, -58, 14], 12, 1.5, 'pad'),
      cap([-5 * s, -74, 6], [-6 * s, -77, 23], 10.5, 1, 'pad'),
      cap([0, -19, -15], [-3 * s, -39, -19], 11, 1, 'pad'),
    ],
    joints: [
      hinge('Wrist', j('deviate'), 'Radial deviation', forward, -36, 20, wristSide),
      hinge('Wrist', j('wrist'), 'Palmar flexion', [0, 0, -s], -65, 75, wristBend),
    ],
    children: [thumb(side), ...rays.map((f) => finger(side, f))],
  }
}
