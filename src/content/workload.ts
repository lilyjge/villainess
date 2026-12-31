import { tray, type Study } from './physical.ts'
import { add, type Vec } from '../physical/schema.ts'

// Each actor supports a compound tray between four pads. The separate
// payload can fall; the benchmark measures the result, not just the intent.
export function workload(count: number): Study {
  const seed = tray()
  const s: Study = {
    fixture: { name: count + ' loaded trays', palace: true, people: [], objects: [], tables: [] },
    commands: [],
    disturbances: [],
    duration: 620,
    note: 'Lift and step twice with a loose load.',
  }
  for (let i = 0; i < count; i++) {
    const x = [0, -1.62, 1.62][i % 3]
    const z = 1.05 - Math.floor(i / 3) * 1.75
    const offset: Vec = [x, 0, z]
    s.fixture.people.push({ ...seed.fixture.people[0], x, z })
    for (const a of seed.fixture.objects!) s.fixture.objects!.push({ ...a, at: add(a.at, offset) })
    for (const desk of seed.fixture.tables!)
      s.fixture.tables!.push({ ...desk, x: x + desk.x, z: z + desk.z })
    for (const c of seed.commands)
      s.commands.push({ ...c, actor: i, duration: c.kind === 'step' ? c.duration : 800 })
    s.commands.push({
      actor: i,
      at: 320,
      kind: 'step',
      left: -0.26,
      forward: 0,
      turn: 0,
      duration: 154,
    })
  }
  return s
}
