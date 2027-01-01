// Calibration pulses are external pushes, never displacements. Identical
// people, timing, lighting and surface geometry appear in all trials.
import { moving, practice, type Layout } from './practice.ts'
import { detail } from './manipulation.ts'
import type { Study } from './physical.ts'
export function attempt(s: Study) {
  for (const p of s.fixture.people) Object.assign(p, detail, { balance: 'delayed' })
  return s
}
export function targetTrial(cm: 0 | 3 | 6, covered: boolean = false) {
  const s = attempt(moving(covered, false))
  s.fixture.name = 'Reach · ' + (covered ? 'blind' : 'open') + ' · ' + cm + ' cm'
  s.note =
    'Look for the painted surface. Choose a point before tick 13, then repeat the reach using the view at tick 72.'
  if (cm)
    s.disturbances.push({
      body: 'loose0',
      force: [cm === 3 ? 1.13 : 1.4, 0, 0],
      tick: 36,
      duration: 8,
    })
  // Close the screen after the first exposure. Reopen it after the last
  // decision, before the hand reaches the table. No cue to a hidden change
  // is available from a different shutter schedule.
  if (covered) s.disturbances.push({ body: 'leaf0', force: [33, 0, 0], tick: 80, duration: 11 })
  s.duration = 380
  s.camera = { eye: [-0.84, 1.64, 1.29], target: [-0.12, 1.14, 0.385], aspect: 1.35 }
  return s
}
export const targetStudies = [false, true].flatMap((covered) =>
  ([0, 3, 6] as const).map((cm) => targetTrial(cm, covered)),
)
export const layouts: (Layout | 'reserve')[] = [
  'recorded',
  'material',
  'orientation',
  'furniture',
  'unseen',
  'reserve',
]
export const roomStudies = layouts.map((layout) => {
  const s = attempt(practice(layout === 'reserve' ? 'recorded' : layout))
  if (layout === 'reserve') {
    // Set aside for the final run, after the walk and placement choices
    // have been fixed using the other rooms.
    const f = s.fixture,
      desk = f.tables![0]
    const dx = -0.074,
      dz = -0.082
    desk.x += dx
    desk.z += dz
    desk.width = 1.635
    for (const o of f.objects!) {
      o.at[0] += dx
      o.at[2] += dz
    }
    f.people[0].yaw = (f.people[0].yaw ?? 0) + 0.154
    f.name = 'West desk'
  }
  s.fixture.name = 'Operate · ' + s.fixture.name
  return s
})
