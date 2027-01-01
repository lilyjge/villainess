// Tasks author only room dimensions, starting pose and timed motor requests.
// Every carried part is a free body, including the sticks and the tray load.
import { lift, stature, trayPass, type Study } from './physical.ts'
import { type Person } from '../physical/schema.ts'
import type { Command } from '../physical/skills.ts'

export const detail: Partial<Person> = {
  balance: 'joints',
  fingers: true,
  eyes: true,
  senseDelay: 1,
}
export function detailed(s: Study, name: string, note: string) {
  s.fixture.name = name
  s.note = note
  for (const p of s.fixture.people) Object.assign(p, detail)
  return s
}
const close: Study['camera'] = {
  eye: [-0.58, 1.34, 1.04],
  target: [-0.166, 1.095, 0.384],
  aspect: 1.18,
}
export function dexterity(task: 'pinch' | 'brush' | 'pair' = 'pinch'): Study {
  const rod = task === 'brush',
    pair = task === 'pair'
  const s = detailed(
    lift(),
    rod ? 'Hand · roll a brush' : pair ? 'Hand · two sticks' : 'Hand · fingertip pinch',
    rod
      ? 'Lift a loose brush and roll the wrist. Compare the painted face before and after rotation.'
      : pair
        ? 'Try to take two separate sticks in one hand. Both are loose.'
        : 'Close the thumb and index finger on a small block. The other fingers stay open.',
  )
  s.camera = close
  const w = rod ? 0.024 : pair ? 0.022 : 0.027
  const h = rod ? 0.024 : pair ? 0.094 : 0.061
  const z = rod ? 0.39 : pair ? 0.387 : 0.395
  s.fixture.objects = [
    {
      size: [w, h, rod ? 0.145 : pair ? 0.015 : 0.036],
      kg: pair ? 0.025 : 0.046,
      color: 0x31796c,
      at: [-0.17, 0.977 + h / 2, z],
    },
  ]
  if (rod)
    s.fixture.objects[0].pieces = [
      { size: [0.019, 0.019, 0.043], kg: 0.006, at: [0, 0, 0.094], color: 0x423124 },
    ]
  if (pair)
    s.fixture.objects.push({
      size: [w, h, 0.015],
      kg: 0.025,
      color: 0xa14029,
      at: [-0.17, 0.977 + h / 2, z + 0.017],
    })
  const [, low, up] = s.commands.filter((c) => c.kind === 'reach')
  const approach = rod || pair ? 0.39 : 0.379
  low.wrist = [-0.17, pair ? 1.136 : 1.105, approach]
  up.wrist = [-0.17, 1.29, approach]
  const hold = s.commands.find((c) => c.kind === 'grip')!
  hold.strength = rod ? 0.85 : 1
  if (task === 'pinch') {
    hold.pinch = true
    hold.strength = 0.8
    hold.fade = 18
  }
  if (rod)
    s.commands.push({
      kind: 'joint',
      actor: 0,
      at: 251,
      duration: 180,
      mode: 'position',
      joint: 'wristRoll_R',
      value: 0.74,
      fade: 56,
    })
  return s
}
export function clearance(revise: boolean) {
  const s = detailed(
    stature(true),
    revise ? 'Reach · lift before extending' : 'Reach · desk edge',
    revise
      ? 'Bring the shorter hand up close to the chest before extending it across the desk.'
      : 'An extended approach catches the desk. Watch the right hand of body 2 and the recovery step.',
  )
  const reaches = s.commands.filter((c) => c.kind === 'reach' && c.actor === 1) as Extract<
    Command,
    { kind: 'reach' }
  >[]
  if (revise) reaches[0].wrist = [-0.18, 1.315, 0.21]
  return s
}
export function slipping(enabled = true, delay = 1) {
  const s = detailed(
    lift('cylinder', 0.32, 0.45),
    enabled ? 'Touch · catch a slip' : 'Touch · fixed grip',
    'A 7 N downward pull starts at tick 245. ' +
      (enabled
        ? 'Opposing fingertip contacts and detected slip can tighten this grip.'
        : 'Keep the same grip throughout the pull.'),
  )
  s.fixture.objects![0].mu = 0.15
  Object.assign(s.fixture.people[0], { senseDelay: delay, tighten: enabled })
  // Keep the hand below the field of view as the perturbation arrives.
  s.commands.push({
    kind: 'joint',
    mode: 'position',
    actor: 0,
    at: 100,
    duration: 290,
    fade: 16,
    joint: 'eyePitch',
    value: -0.44,
  })
  s.camera = close
  s.disturbances = [{ body: 'loose0', force: [0, -7, 0], duration: 54, tick: 245 }]
  return s
}
export function glance() {
  const s = detailed(
    lift(),
    'Sight · glance',
    'Eyes only. Compare the pupil movements with the view through the same moving eye frame.',
  )
  s.camera = { eye: [0.08, 1.58, 0.65], target: [0, 1.57, 0.038] }
  const p = s.fixture.people[0]
  delete p.pose
  delete s.fixture.tables
  s.fixture.objects = [-1, 1].map((x, i) => ({
    at: [x * 0.68, 1.55, 1.24],
    size: [0.27, 0.25, 0.15],
    fixed: true,
    color: i ? 0x288d75 : 0xbb3328,
  }))
  s.commands = []
  for (const [at, angle] of [
    [25, 0.51],
    [92, -0.51],
    [160, 0],
  ]) {
    s.commands.push({
      kind: 'joint',
      actor: 0,
      at,
      duration: 250 - at,
      mode: 'position',
      joint: 'eyeYaw',
      value: angle,
      fade: 8,
    })
  }
  s.commands.push({
    kind: 'joint',
    actor: 0,
    at: 179,
    duration: 71,
    mode: 'position',
    joint: 'eyePitch',
    value: 0.3,
    fade: 10,
  })
  s.duration = 237
  return s
}
export function handoff(late = false) {
  return detailed(
    trayPass(late),
    late ? 'Hand · release too soon' : 'Hand · pass a load',
    'Four hands, twenty independently controlled digits and a loose weight. Inspect the contacts during the exchange.',
  )
}
export const handStudies = [
  dexterity(),
  dexterity('brush'),
  dexterity('pair'),
  handoff(),
  handoff(true),
  clearance(false),
  clearance(true),
  slipping(false),
  slipping(),
  glance(),
]
