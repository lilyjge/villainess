// MuJoCo compound hinge chains in the day rig's frame. Geometries
// contribute real mass and inertia. No welded base or driven collision mesh.
import { metres as m, mul, sides, sign, type Axis, type Person, type Vec } from './schema.ts'
import { hand as articulatedHand, type Hinge } from './hand.ts'
const x: Vec = [1, 0, 0],
  y: Vec = [0, 1, 0],
  z: Vec = [0, 0, 1],
  flex: Vec = [-1, 0, 0]
export const stance = Math.acos((m.pelvis - m.ankle) / (m.thigh + m.shin))
export const eye: Vec = [0, 0.076, 0.089]
export function human(id: number, p: Person) {
  const s = p.scale ?? 1,
    prefix = 'p' + id + '_'
  const axes: Axis[] = [],
    motors: string[] = [],
    excludes: string[] = []
  const v = (a: Vec) => mul(a, s).join(' ')
  function bone(parent: string, child: string, at: Vec, inside: string, ...joints: Hinge[]) {
    const hinges = joints.map(
      ([name, direction, lo, hi, limit, kp, kd, rest = 0, armature = 0.025]) => {
        const effort = limit * s ** 4
        axes.push({
          name,
          parent,
          child,
          direction,
          range: [lo, hi],
          effort,
          kp: kp * s ** 4,
          kd: kd * s ** 5,
          rest,
        })
        motors.push(
          `<motor name="${prefix + name}" joint="${prefix + name}" ctrlrange="${-effort} ${effort}"/>`,
        )
        return `<joint name="${prefix + name}" axis="${direction.join(' ')}" range="${lo} ${hi}" armature="${armature * s ** 5}" damping="${kd * 0.04 * s ** 4}"/>`
      },
    )
    return `<body name="${prefix + child}" pos="${v(at)}">${hinges.join('')}${inside}</body>`
  }
  const cap = (from: Vec, to: Vec, r: number, kg: number) =>
    `<geom type="capsule" fromto="${v(from)} ${v(to)}" size="${r * s}" mass="${kg * s ** 3}"/>`
  const box = (at: Vec, half: Vec, kg: number, attr = '') =>
    `<geom type="box" pos="${v(at)}" size="${v(half)}" mass="${kg * s ** 3}" ${attr}/>`
  const legs = sides
    .map((side) => {
      const j = (name: string) => name + '_' + side
      excludes.push(`<exclude body1="${prefix}Spine" body2="${prefix + j('Thigh')}"/>`)
      const toe = bone(
        j('Foot'),
        j('Toe'),
        [0, -0.052, 0.112],
        box([0, 0, 0.029], [0.05, 0.029, 0.029], 0.19, 'class="sole"'),
        [j('toe'), x, -0.75, 0.22, 18, 130, 4, 0, 0.012],
      )
      const ankle = bone(
        j('Shin'),
        j('Foot'),
        [0, -m.shin, 0],
        box([0, -0.052, 0.018], [0.052, 0.029, 0.094], 0.83, 'class="sole"') + toe,
        [j('ankle'), x, -0.92, 0.85, 135, 1250, 39, -stance, 0.08],
        [j('ankleRoll'), z, -0.55, 0.55, 90, 950, 30, 0, 0.07],
      )
      const shin = bone(
        j('Thigh'),
        j('Shin'),
        [0, -m.thigh, 0],
        cap([0, -0.024, 0], [0, -0.396, 0], 0.046, 3.2) + ankle,
        [j('knee'), x, 0, 2.55, 205, 1900, 72, 2 * stance, 0.16],
      )
      return bone(
        'Hips',
        j('Thigh'),
        [0.082 * sign(side), 0, 0],
        cap([0, -0.06, 0], [0, -0.414, 0], 0.068, 6.25) + shin,
        [j('hipTurn'), y, -0.86, 0.86, 90, 750, 39, 0, 0.12],
        [j('hipRoll'), z, -0.8, 0.8, 150, 1700, 85, 0, 0.18],
        [j('hip'), x, -2.15, 0.76, 230, 2100, 105, -stance, 0.22],
      )
    })
    .join('')
  const arms = sides
    .map((side) => {
      const j = (name: string) => name + '_' + side
      const fingers = p.fingers
        ? articulatedHand(side, bone, box)
        : [-1, 1]
            .map((dir) => {
              const digit = dir === sign(side) ? 'Fingers' : 'Thumb'
              return bone(
                j('Hand'),
                j(digit),
                [dir * 0.043, -0.055, 0],
                box(
                  [0, -0.035, 0],
                  [0.011, 0.035, digit === 'Thumb' ? 0.012 : 0.022],
                  0.055,
                  'class="pad"',
                ),
                [
                  j(digit === 'Thumb' ? 'thumb' : 'curl'),
                  [0, 0, -dir],
                  -0.43,
                  0.48,
                  2,
                  14,
                  0.23,
                  -0.12,
                  0.002,
                ],
              )
            })
            .join('')
      const hand = bone(
        j('Forearm'),
        j('Hand'),
        [0, -m.forearm, 0],
        box([0, -0.026, 0], [0.046, 0.027, p.fingers ? 0.032 : 0.026], 0.28) + fingers,
        [j('wrist'), x, -1.55, 2.05, 21, 180, 5, 0, 0.015],
        [j('wristRoll'), z, -0.94, 0.94, 14, 120, 3, 0, 0.01],
      )
      const forearm = bone(
        j('UpperArm'),
        j('Forearm'),
        [0, -m.upper, 0],
        cap([0, -0.025, 0], [0, -0.206, 0], 0.032, 0.95) + hand,
        [j('elbow'), flex, 0, 2.55, 55, 315, 12, 0.28, 0.036],
        [j('pronate'), y, -1.6, 1.6, 14, 90, 3, 0, 0.013],
      )
      // A shoulder projects just outside the trunk. Exclude only adjoining
      // layers of the proxy jacket at the shoulder and waist.
      excludes.push(`<exclude body1="${prefix}Spine" body2="${prefix + j('UpperArm')}"/>`)
      return bone(
        'Chest',
        j('UpperArm'),
        [sign(side) * m.shoulder, 0.167, 0],
        cap([0, -0.012, 0], [0, -0.235, 0], 0.041, 1.55) + forearm,
        [j('spread'), z, -1.95, 1.95, 58, 430, 20, 0.18 * sign(side), 0.055],
        [j('shoulder'), flex, -1.4, 2.9, 78, 470, 23, -0.12, 0.06],
        [j('twist'), y, -1.4, 1.4, 34, 180, 7, 0, 0.025],
      )
    })
    .join('')
  // A conjugate gaze pivot sits at the cyclopean camera. It shares the
  // head's original mass budget. The eye can move without a neck command.
  const optics = p.eyes
    ? bone(
        'Head',
        'Eyes',
        eye,
        `<inertial pos="0 0 0" mass="${0.012 * s ** 3}" diaginertia="${[1, 1, 1].map(() => 0.000004 * s ** 5).join(' ')}"/><site name="${prefix}eye" pos="0 0 0" size=".002"/>`,
        ['eyeYaw', y, -0.63, 0.63, 0.032, 0.16, 0.004, 0, 0.000045],
        ['eyePitch', x, -0.45, 0.52, 0.032, 0.16, 0.004, 0, 0.000045],
      )
    : `<site name="${prefix}eye" pos="${v(eye)}" size=".002"/>`
  const head = bone(
    'Neck',
    'Head',
    [0, 0.098, 0.013],
    cap([0, 0.032, 0.013], [0, 0.126, 0.013], 0.084, p.eyes ? 4.188 : 4.2) +
      optics +
      `
    <site name="${prefix}ear" pos="${v([0, 0.05, 0])}" size=".002"/>`,
    ['pitch', x, -0.58, 0.84, 21, 150, 7, 0, 0.021],
    ['tilt', z, -0.5, 0.5, 18, 120, 6, 0, 0.021],
  )
  const neck = bone(
    'Chest',
    'Neck',
    [0, 0.219, 0.003],
    cap([0, 0.002, 0], [0, 0.073, 0], 0.042, 0.72) + head,
    ['look', y, -1.25, 1.25, 20, 120, 6, 0, 0.025],
  )
  const chest = bone(
    'Spine',
    'Chest',
    [0, 0.12, 0],
    cap([0, 0.025, 0], [0, 0.12, 0], 0.105, 10.9) + neck + arms,
    ['twist', y, -0.8, 0.8, 86, 520, 40, 0, 0.13],
  )
  const spine = bone(
    'Hips',
    'Spine',
    [0, 0.106, 0],
    cap([0, 0, 0], [0, 0.07, 0], 0.083, 4.5) + chest,
    ['bend', x, -0.45, 1.1, 145, 1050, 65, 0, 0.16],
    ['lean', z, -0.58, 0.58, 120, 990, 60, 0, 0.16],
  )
  const body = `<body name="${prefix}Hips" pos="${p.x} ${s * m.pelvis + (p.elevation ?? 0)} ${p.z}" axisangle="0 1 0 ${p.yaw ?? 0}">
  <freejoint name="${prefix}root"/>${cap([-0.066, 0, 0], [0.066, 0, 0], 0.088, 8.6)}${spine}${legs}</body>`
  return { body, motors: motors.join(''), axes, excludes: excludes.join('') }
}
