// Voluntary range-of-motion samples in degrees, for the inspection bench.
// They are never consulted by the solver, the actor or a task controller.
import { adult } from '../physical/human/body.ts'
import type { Study } from './physical.ts'
import { rad } from '../physical/human/segments.ts'
import { sides, type Side } from '../physical/schema.ts'

type Angles = Record<string, number>
export const opposition: Record<'Index' | 'Middle' | 'Ring' | 'Little', Angles> = {
  Index: {
    thumbOppose: 21,
    thumbLift: 16,
    thumbBase: -7,
    thumbSpread: 8,
    thumb: 27,
    thumbTip: 25,
    indexSpread: -7,
    index: 61,
    indexPIP: 60,
    indexTip: 26,
  },
  Middle: {
    thumbOppose: 30,
    thumbLift: 25,
    thumbBase: 10,
    thumbSpread: 0,
    thumb: 11,
    thumbTip: 17,
    middleSpread: -5,
    middle: 58,
    middlePIP: 49,
    middleTip: 40,
  },
  Ring: {
    thumbOppose: 33,
    thumbLift: 32,
    thumbBase: 14,
    thumbSpread: 1,
    thumb: 16,
    thumbTip: 13,
    ringCup: 6,
    ringSpread: -6,
    ring: 50,
    ringPIP: 61,
    ringTip: 22,
  },
  Little: {
    thumbOppose: 47,
    thumbLift: 36,
    thumbBase: 11,
    thumbSpread: 3,
    thumb: 22,
    thumbTip: 10,
    littleCup: 9,
    littleSpread: -6,
    little: 48,
    littlePIP: 52,
    littleTip: 17,
  },
}
export const curl: Angles = Object.fromEntries(
  ['index', 'middle', 'ring', 'little'].flatMap((n) => [
    [n, 91],
    [n + 'PIP', 118],
    [n + 'Tip', 78],
  ]),
)
export function angles(values: Angles, which: Side | 'both' = 'both') {
  const pose: Angles = {}
  for (const side of which === 'both' ? sides : [which])
    for (const [name, angle] of Object.entries(values)) pose[name + '_' + side] = angle * rad
  return pose
}

export const anatomyStudy: Study = {
  fixture: { name: 'Human anatomy', people: [adult()] },
  commands: [],
  disturbances: [],
  duration: 0,
  note: '126 joint axes · Free pelvis · No task controller',
}
export const fistThumb: Angles = {
  thumbOppose: 19,
  thumbLift: 25,
  thumbBase: 10,
  thumbSpread: 8,
  thumb: 29,
  thumbTip: 74,
}
export const fistFingers: Angles = {
  ...curl,
  ringCup: 3,
  littleCup: 9,
  ringSpread: 0,
  littleSpread: 2,
  little: 87,
  littlePIP: 109,
  littleTip: 70,
}
