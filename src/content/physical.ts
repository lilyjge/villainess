// Optional experiments. Nothing in the solver recognizes a test or a prop.
import { practice, moving } from './practice.ts'
import { incline, impact } from './mechanics.ts'
import { arm, type Command, type Request } from '../physical/skills.ts'
import {
  sides,
  sign,
  type Side,
  type Fixture,
  type Person,
  type Vec,
  type Part,
} from '../physical/schema.ts'
import { PhysicalWorld } from '../physical/world.ts'
export type Study = {
  fixture: Fixture
  camera?: { eye: Vec; target: Vec; aspect?: number }
  commands: Command[]
  disturbances: { body: string; force: Vec; tick: number; duration: number }[]
  duration: number
  note: string
}
const resident = (): Person => ({ x: 0, z: 0 })
const desk = () => ({ x: 0, y: 0, z: 0.56, height: 0.977, width: 1.14, depth: 0.55 })
function study(name: string, note: string, duration: number, setup: Partial<Fixture> = {}): Study {
  return {
    fixture: { name, people: [resident()], ...setup },
    commands: [],
    disturbances: [],
    duration,
    note,
  }
}
function at(s: Study, actor: number, tick: number, c: Request) {
  s.commands.push({ ...c, actor, at: tick })
}
function reach(s: Study, actor: number, side: Side, wrist: Vec, tick = 0, fade = 0) {
  const p = s.fixture.people[actor]
  // The demonstration looks down at its hands. This is an explicit motor
  // request, fixed in advance, with no access to the load's motion.
  if (!s.commands.some((c) => c.actor === actor && c.kind === 'gaze')) {
    p.pose = { ...p.pose, pitch: 0.71 }
    at(s, actor, 0, { kind: 'gaze', pitch: 0.71, yaw: 0, duration: s.duration + 300 })
  }
  if (tick === 0 && !fade) {
    p.pose ??= {}
    for (const [key, value] of Object.entries(arm(side, wrist))) p.pose[key + '_' + side] = value
  }
  at(s, actor, tick, { kind: 'reach', side, wrist, duration: s.duration + 300, fade })
}
function grip(s: Study, actor: number, side: Side, strength: number, tick: number, duration = 600) {
  at(s, actor, tick, { kind: 'grip', side, strength, duration, fade: 15 })
}
export function start(s: Study) {
  const w = new PhysicalWorld(s.fixture)
  try {
    for (const c of s.commands) {
      if (w.request(c.actor, c, c.at)) continue
      // An anatomy comparison can remove the requested motor. Keep the
      // other inputs and leave the missing capability in the developer log.
      const r = w.rigs[c.actor]
      if (r && c.kind === 'joint' && !r.axes.some((a) => a.name === c.joint)) continue
      if (r && c.kind === 'grip' && c.pinch && !w.fixture.people[c.actor].fingers) continue
      throw Error(w.gaps.at(-1))
    }
    for (const l of s.disturbances) w.disturb(l.body, l.force, l.duration, l.tick)
    return w
  } catch (e) {
    w.free()
    throw e
  }
}
export function lift(shape: 'box' | 'cylinder' = 'cylinder', kg = 0.15, strength = 0.7) {
  const size: Vec = shape === 'box' ? [0.055, 0.035, 0.12] : [0.057, 0.086, 0.057]
  const h = 0.977 + size[1] / 2
  const item: Part = { at: [-0.17, h, 0.39], size, kg, color: 0x3a8876 }
  if (shape === 'cylinder') item.shape = shape
  const s = study(
    kg > 1
      ? 'Overload'
      : strength < 0.4
        ? 'Weak grip'
        : shape === 'box'
          ? 'Flat block'
          : 'Cylinder',
    'Close the opposing pads, lift, then release over the desk.',
    390,
    { objects: [item], tables: [desk()] },
  )
  reach(s, 0, 'R', [-0.17, 1.28, 0.28], 0, 65)
  reach(s, 0, 'R', [-0.17, 1.123, 0.39], 90, 40)
  grip(s, 0, 'R', strength, 150, 175)
  reach(s, 0, 'R', [-0.17, 1.31, 0.39], 190, 66)
  return s
}
export function surface(slick = false, shape: 'box' | 'cylinder' = 'cylinder') {
  const s = lift(shape, 1.25, 0.56)
  s.fixture.name = (slick ? 'Polished ' : 'Rough ') + shape
  s.fixture.objects![0].mu = slick ? 0.025 : 0.58
  s.note = 'Same 1.25 kg load and squeeze. Only the material changes between trials.'
  return s
}
export function stature(adapt = false) {
  const s = lift()
  s.fixture.name = adapt ? 'Revised reach' : 'One desk, two statures'
  s.note = adapt
    ? 'The shorter resident changes only the three wrist targets.'
    : 'The same movements at 93% stature meet the same full-height desk.'
  const p = s.fixture.people[0]
  p.x = -0.5
  s.fixture.people.push({ ...p, x: 0.5, scale: 0.93 })
  s.fixture.tables![0].width = 2.2
  const a = s.fixture.objects![0]
  a.at[0] -= 0.5
  const b = structuredClone(a)
  b.at[0] += 1
  s.fixture.objects!.push(b)
  const targets: Vec[] = [
    [-0.18, 1.3, 0.37],
    [-0.17 / 0.93, 1.2, 0.39 / 0.93],
    [-0.17 / 0.93, 1.365, 0.39 / 0.93],
  ]
  for (const c of structuredClone(s.commands)) {
    c.actor = 1
    if (adapt && c.kind === 'reach') c.wrist = targets.shift()!
    s.commands.push(c)
  }
  return s
}

export function exchange(late = false) {
  const s = study(
    late ? 'Missed handoff' : 'Pass the bar',
    'Two grips can share the weight. Watch the load when the first grip opens.',
    340,
    {
      people: [resident(), { x: 0, z: 0.92, yaw: Math.PI }],
      tables: [{ ...desk(), z: 0.46, depth: 0.34 }],
      objects: [{ at: [-0.17, 1.02, 0.46], size: [0.055, 0.086, 0.3], kg: 0.24 }],
    },
  )
  reach(s, 0, 'R', [-0.17, 1.123, 0.37])
  grip(s, 0, 'R', 0.74, 15, 170)
  reach(s, 0, 'R', [-0.17, 1.28, 0.37], 48, 50)
  reach(s, 1, 'L', [0.17, 1.344, 0.37])
  reach(s, 1, 'L', [0.17, 1.28, 0.37], 100, 40)
  grip(s, 1, 'L', 0.74, late ? 215 : 145, 150)
  reach(s, 0, 'R', [-0.17, 1.34, 0.31], 195, 36)
  reach(s, 1, 'L', [0.17, 1.23, 0.3], 240, 45)
  return s
}
export function tray(heavy = false) {
  const board: Part = {
    at: [0, 0.989, 0.37],
    size: [0.41, 0.024, 0.19],
    kg: 0.32,
    color: 0x923f28,
    pieces: sides.map((side) => ({
      at: [sign(side) * 0.17, 0.054, 0],
      size: [0.055, 0.084, 0.088],
      kg: 0.065,
      color: 0xd09959,
    })),
  }
  const s = study(
    heavy ? 'Unstable tray' : 'Carry a tray',
    'Both hands support the rails. The top weight is a separate free body.',
    365,
    {
      tables: [desk()],
      objects: [
        board,
        {
          at: [0, 1.046, 0.37],
          size: [0.064, 0.09, 0.064],
          kg: heavy ? 4 : 0.15,
          shape: 'cylinder',
          mu: heavy ? 0.09 : 0.54,
        },
      ],
    },
  )
  for (const side of sides) {
    reach(s, 0, side, [sign(side) * 0.17, 1.146, 0.37])
    grip(s, 0, side, 0.74, 20, 305)
    reach(s, 0, side, [sign(side) * 0.17, 1.291, 0.37], 55, 65)
  }
  at(s, 0, 140, { kind: 'step', forward: 0, left: 0.26, turn: 0, duration: 152 })
  return s
}
export function push(kg = 0.2, mu = 1, opposed = false) {
  const s = study(
    opposed
      ? 'Opposed push'
      : mu < 0.2
        ? 'Slick floor'
        : kg > 1
          ? 'Resisted push'
          : 'Push at the desk',
    'The same forward reach meets a different resistance.',
    210,
    {
      people: opposed ? [resident(), { x: 0, z: 0.92, yaw: Math.PI }] : [resident()],
      // Specify the desired sole–floor coefficient. The sole material is 1.
      floorMu: mu ** 2,
      tables: [{ ...desk(), z: 0.47, depth: 0.47 }],
      objects: [{ at: [-0.17, 1.022, 0.35], size: [0.125, 0.09, 0.082], kg, mu: 0.67 }],
    },
  )
  reach(s, 0, 'R', [-0.17, 1.122, 0.262])
  reach(s, 0, 'R', [-0.17, 1.122, 0.475], 30, 88)
  if (opposed) {
    reach(s, 1, 'L', [0.17, 1.122, 0.44])
    reach(s, 1, 'L', [0.17, 1.23, 0.28], 105, 45)
  }
  return s
}
export function crossing(west = false, blocked = false) {
  const z = west ? 3.45 : -9.92
  const x = west ? -3.4 : 1.68
  const s = study(
    blocked ? 'Blocked passage' : west ? 'West threshold' : 'Moon gate',
    'Lift, back through the threshold in two bouts, then stop. There is no path correction.',
    545,
    {
      palace: true,
      people: [
        { x, z, yaw: west ? -Math.PI / 2 : 0 },
        west ? { x: -1.7, z: 2.65, yaw: -Math.PI / 2 } : { x: 0.34, z: -11.7, yaw: 0.8 },
      ],
      tables: [
        {
          ...desk(),
          x: west ? x - 0.56 : x,
          z: west ? z : z + 0.56,
          width: west ? 0.55 : 1.14,
          depth: west ? 1.14 : 0.55,
        },
      ],
      objects: [
        {
          at: west ? [x - 0.39, 1.02, z - 0.17] : [x - 0.17, 1.02, z + 0.39],
          size: [0.057, 0.086, 0.057],
          kg: 0.14,
          shape: 'cylinder',
        },
      ],
    },
  )
  s.camera = west
    ? { eye: [-5.9, 1.4, 4.68], target: [-2.66, 0.9, 3.46] }
    : { eye: [3.4, 1.42, -7.32], target: [1.68, 0.9, -10.6] }
  if (blocked)
    s.fixture.panels = [
      {
        x: 1.68,
        y: 0,
        z: -10.86,
        width: 1.2,
        depth: 0.15,
        height: 1.32,
        finish: 'lattice',
        loss: 22,
      },
    ]
  reach(s, 0, 'R', [-0.17, 1.123, 0.39])
  grip(s, 0, 'R', 0.74, 15, 850)
  reach(s, 0, 'R', [-0.17, 1.287, 0.39], 45, 55)
  at(s, 0, 115, { kind: 'step', left: 0, forward: -0.75, turn: 0, duration: 165 })
  at(s, 0, 335, { kind: 'step', left: 0, forward: -0.85, turn: 0, duration: 170 })
  return s
}
export function trayPass(late = false) {
  const s = tray()
  s.fixture.name = late ? 'Early release' : 'Pass a loaded tray'
  s.duration = 420
  s.fixture.people.push({ x: 0, z: 1, yaw: Math.PI })
  s.fixture.tables = [{ ...desk(), depth: 0.4, z: 0.5 }]
  const [board, cup] = s.fixture.objects!
  board.size[2] = 0.38
  board.at[2] = cup.at[2] = 0.5
  board.pieces = board.pieces!.flatMap((p) =>
    [-0.13, 0.13].map((d) => ({ ...p, at: [p.at[0], p.at[1], d] as Vec })),
  )
  s.commands = s.commands.filter((c) => c.kind !== 'step')
  for (const c of s.commands) if (c.kind === 'grip') c.duration = late ? 141 : 212
  for (const side of sides) {
    const x = sign(side) * 0.17
    reach(s, 1, side, [x, 1.338, 0.28])
    reach(s, 1, side, [x, 1.283, 0.37], 115, 48)
    grip(s, 1, side, 0.74, 176, 185)
    reach(s, 0, side, [x, 1.338, 0.31], 240, 46)
    reach(s, 1, side, [x, 1.21, 0.29], 288, 60)
  }
  s.note = 'A second pair of hands takes the far rails. No attachment or ownership changes.'
  return s
}
export function slide(tool = false, obstructed = false) {
  const at: Vec = [0.17, 1.48, 0.38]
  const fixed: Part = {
    fixed: true,
    at: [0.75, 1.147, 0.38],
    size: [0.05, 0.34, 0.12],
    color: 0x763329,
  }
  const objects: Part[] = []
  if (tool)
    objects.push({ at: [-0.174, 1.022, 0.38], size: [0.12, 0.09, 0.073], kg: 0.28, mu: 0.38 })
  if (obstructed) objects.push({ at: [0.578, 1.027, 0.38], size: [0.135, 0.1, 0.095], kg: 0.56 })
  objects.push(fixed)
  const s = study(
    obstructed ? 'Jammed leaf' : tool ? 'Loose pusher' : 'Sliding leaf',
    'Move the leaf by its exposed edge. The loose block can jam against the return.',
    220,
    {
      tables: [{ ...desk(), z: 0.43, depth: 0.35, width: 1.7 }],
      objects,
      leaves: [
        {
          part: { at, size: [0.54, 0.988, 0.058], kg: 3.4, loss: 32 },
          axis: [1, 0, 0],
          travel: 0.28,
          start: 0,
          drag: 10,
        },
      ],
    },
  )
  reach(s, 0, 'R', [tool ? -0.31 : -0.185, 1.125, 0.38])
  reach(s, 0, 'R', [tool ? -0.009 : 0.114, 1.125, 0.38], 25, 98)
  return s
}
// Repeat a fixed utterance on the far side. Only the painted strip varies
// within each pair. Neither its material nor its presence is an action hint.
export function aperture(jammed = false, red = false) {
  const s = slide(true, jammed)
  s.fixture.name = (jammed ? 'Narrow' : 'Open') + ' aperture · ' + (red ? 'red' : 'jade')
  s.note = 'The same speaker calls from behind the leaf. Check the strip and the words at tick 202.'
  s.fixture.people[0].pose!.pitch = 0
  const gaze = s.commands.find((c) => c.kind === 'gaze')!
  if (gaze.kind === 'gaze') gaze.pitch = 0
  s.fixture.people.push({ x: 0.559, z: 1.7, yaw: Math.PI })
  at(s, 1, 152, { kind: 'speak', level: 59, words: 'Wait.', duration: 60 })
  s.fixture.objects!.push({
    at: [0.305, 1.57, 0.7],
    fixed: true,
    size: [0.042, 0.14, 0.02],
    color: red ? 0xcc2516 : 0x008e77,
  })
  return s
}
export function lid(blocked = false) {
  const s = study(
    blocked ? 'Blocked lid' : 'Hinged lid',
    'A rising hand catches the underside of a projecting lid. The hinge has a hard travel stop.',
    225,
    {
      tables: [{ ...desk(), z: 0.42, depth: 0.31 }],
      objects: [
        { fixed: true, at: [-0.17, 1.067, 0.47], size: [0.21, 0.18, 0.04] },
        ...(blocked
          ? [{ fixed: true, at: [-0.17, 1.26, 0.346] as Vec, size: [0.22, 0.05, 0.13] as Vec }]
          : []),
      ],
      lids: [
        {
          part: { at: [-0.17, 1.174, 0.39], size: [0.192, 0.028, 0.19], kg: 0.24 },
          stop: 0.92,
          start: 0,
        },
      ],
    },
  )
  reach(s, 0, 'R', [-0.17, 1.118, 0.35])
  reach(s, 0, 'R', [-0.17, 1.31, 0.381], 20, 80)
  reach(s, 0, 'R', [-0.17, 1.12, 0.345], 130, 65)
  return s
}
export function walkTrial(off = false) {
  const s = study(
    off ? 'Unassisted walk' : 'Walk and turn',
    'Forward, turn, then side step. Compare foot contact with the upright aid disabled.',
    555,
    {
      palace: true,
      people: [
        { x: -0.55, z: 1.45 },
        { x: 0.9, z: 1.45, scale: 0.93 },
      ],
    },
  )
  s.camera = { eye: [3.96, 1.5, 3.5], target: [0.12, 0.85, 1.88] }
  for (let actor = 0; actor < 2; actor++) {
    at(s, actor, 20, { kind: 'step', forward: 0.83, left: 0, turn: 0, duration: 190 })
    at(s, actor, 236, { kind: 'step', forward: 0, left: 0, turn: 1.25, duration: 150 })
    at(s, actor, 405, { kind: 'step', forward: 0, left: 0.28, turn: 0, duration: 110 })
    if (off) at(s, actor, 0, { kind: 'off', system: 'balance', duration: s.duration })
  }
  return s
}
export function balance(force = 560, recover = true, lateral = 0) {
  const s = study(
    lateral ? 'Oblique push' : force > 600 ? 'Fall' : recover ? 'Recovery step' : 'No recovery',
    lateral
      ? 'The same chest push with a small sideways component. Compare which side meets the ground.'
      : 'A brief external push at the chest. Observe support and the free pelvis.',
    235,
    { palace: true, people: [{ x: 0, z: 1.15 }] },
  )
  s.camera = { eye: [3.33, 1.39, 1.59], target: [0, 0.8, 2.08] }
  if (!recover) at(s, 0, 0, { kind: 'off', system: 'recovery', duration: 300 })
  s.disturbances.push({ body: 'p0_Chest', force: [lateral, 0, force], tick: 42, duration: 6 })
  return s
}
export function sit() {
  const s = study(
    'Sit and rise',
    'The pelvis rests on a solid bench. Only the leg and trunk targets change.',
    320,
    {
      objects: [{ fixed: true, at: [0, 0.221, -0.37], size: [0.57, 0.442, 0.4], color: 0x86322c }],
    },
  )
  at(s, 0, 10, { kind: 'sit', amount: 1, fade: 100, duration: 170 })
  at(s, 0, 180, { kind: 'sit', amount: 0, fade: 100, duration: 115 })
  return s
}
export function unpowered() {
  const s = study(
    'Motors off',
    'Disable every drive and the upright aid. Observe the joints settle against their stops.',
    310,
    {
      people: [resident(), { x: 1, z: 0, scale: 0.93 }],
    },
  )
  for (const actor of [0, 1]) at(s, actor, 30, { kind: 'off', system: 'motors', duration: 500 })
  return s
}
export function freePlay() {
  return study(
    'Free play',
    'Direct the selected body. Every command shares the same 60 Hz clock.',
    0,
    {
      palace: true,
      people: [
        { x: 0, z: 1 },
        { x: 0.78, z: 2.06, yaw: Math.PI },
      ],
      tables: [{ ...desk(), z: 1.5, depth: 0.39 }],
      objects: [
        { at: [-0.17, 1.02, 1.39], size: [0.057, 0.086, 0.057], shape: 'cylinder', kg: 0.18 },
        { at: [0.17, 1.0, 1.39], size: [0.055, 0.046, 0.1], color: 0xb23e31, kg: 0.26 },
      ],
    },
  )
}
// Preserve the rate-sensitive spill alongside the improved contact model.
// The masses, materials, hands and input sequence are identical to tray(true).
export function earlierTray() {
  const s = tray(true)
  s.fixture.name = 'Unstable tray · earlier friction'
  s.fixture.noSlip = false
  s.note = 'Compare with Unstable tray. Only the solver settings change. The load spills and rolls.'
  return s
}
export const studies = [
  trayPass(),
  freePlay(),
  lift(),
  lift('box'),
  lift('cylinder', 0.15, 0.24),
  lift('cylinder', 11),
  stature(),
  stature(true),
  exchange(),
  exchange(true),
  tray(),
  tray(true),
  trayPass(true),
  push(),
  push(6),
  push(6, 0.065),
  push(0.2, 1, true),
  slide(),
  slide(true),
  slide(true, true),
  aperture(),
  aperture(false, true),
  aperture(true),
  aperture(true, true),
  lid(),
  lid(true),
  walkTrial(),
  walkTrial(true),
  sit(),
  unpowered(),
  balance(),
  balance(560, false),
  balance(710),
  crossing(),
  crossing(true),
  crossing(false, true),
  surface(),
  surface(true),
  surface(false, 'box'),
  surface(true, 'box'),
  practice(),
  practice('material'),
  practice('orientation'),
  practice('furniture'),
  practice('unseen'),
  moving(false, false),
  moving(),
  moving(true),
  incline(),
  incline(true),
  impact(),
  impact(true),
  balance(710, true, 1),
  earlierTray(),
]
