import assert from 'node:assert/strict'
import { test } from 'node:test'
import { overheadStudies } from '../src/content/overhead.ts'
import { start } from '../src/content/physical.ts'
import { sign, sides, type Vec } from '../src/physical/schema.ts'
import { arm } from '../src/physical/skills.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

const target: Vec = [-0.17, 1.411, 0.436]
const room = () =>
  new PhysicalWorld({
    name: 'Raised arm',
    people: [{ x: 0, z: 0, fingers: true, eyes: true, balance: 'delayed' }],
  })

test('the original targets stay exact and high reaches cross shoulder height without flipping', () => {
  assert.deepEqual(arm('R', target), {
    spread: -2.594030418,
    shoulder: 0.979809927,
    elbow: 1.002000279,
    wrist: 1.981810207,
    wristRoll: 2.594030418,
  })
  assert.deepEqual(arm('R', target, false), arm('R', target))
  for (const side of sides)
    for (const z of [0.436, 0.5]) {
      const pose = (y: number) => Object.values(arm(side, [sign(side) * 0.17, y, z], true))
      const lower = pose(1.369),
        upper = pose(1.371)
      assert(lower.every((v, i) => Math.abs(v - upper[i]) < 0.1))
    }
})

test('the same low starting wrist rises with less lateral motion', (t) => {
  for (const high of [false, true]) {
    const w = room()
    t.after(() => w.free())
    const move = { kind: 'reach', side: 'R', duration: 360, fade: 75 } as const
    assert(w.request(0, { ...move, wrist: [-0.17, 1.125, 0.28] }))
    assert(w.request(0, { ...move, high, wrist: target }, 84))
    w.advance(84)
    let drift = 0
    while (w.tick < 180) {
      w.step()
      drift = Math.max(drift, Math.abs(w.at('p0_Hand_R')[0] - target[0]))
    }
    assert(high ? drift < 0.01 : drift > 0.1)
    if (high) assert(Math.abs(w.at('p0_Hand_R')[1] - target[1]) < 0.005)
  }
})

test('high reach stays inside the hinges and yields to direct input, cancellation and power loss', (t) => {
  const w = room()
  t.after(() => w.free())
  const request = { kind: 'reach', side: 'R', wrist: target, high: true, duration: 80 } as const
  assert(w.request(0, request))
  assert(w.drive(0).goals.twist_R.value < 0)
  assert(w.request(0, { ...request, high: false }))
  assert.equal(w.drive(0).goals.twist_R.value, 0)
  assert(w.cancel(1))
  assert(w.drive(0).goals.twist_R.value < 0)
  for (const wrist of [
    [-0.145, 1.37, 0],
    [-1, 2.1, 0],
    [0.5, 0.9, -0.1],
  ] as Vec[]) {
    assert(w.request(0, { ...request, wrist }))
    const { goals } = w.drive(0)
    for (const a of w.rigs[0].axes)
      if (goals[a.name].source === 'reach')
        assert(goals[a.name].value >= a.range[0] && goals[a.name].value <= a.range[1])
  }
  const overrides = ['spread_R', 'shoulder_R', 'elbow_R', 'twist_R', 'wrist_R', 'wristRoll_R']
  for (const joint of overrides) {
    assert(
      w.request(0, {
        kind: 'joint',
        joint,
        mode: 'position',
        value: 0.12,
        cap: 0.08,
        duration: 20,
      }),
    )
  }
  assert(w.request(0, request))
  w.step()
  const { goals } = w.drive(0)
  for (const joint of overrides) {
    const a = w.rigs[0].axes.find((axis) => axis.name === joint)!
    assert(goals[joint].manual)
    assert.equal(goals[joint].value, 0.12)
    assert(Math.abs(w.data.ctrl[a.u]) <= 0.08)
  }
  assert(w.request(0, { kind: 'off', system: 'motors', duration: 4 }))
  w.step()
  assert(w.data.ctrl.every((value: number) => value === 0))
})

test('the raised fingertip pushes a loose block and a cylinder at both rates and can miss', () => {
  const [original, raised, shorter, far] = overheadStudies
  for (const study of overheadStudies)
    for (const substeps of [12, 24]) {
      const s = structuredClone(study)
      s.fixture.substeps = substeps
      const w = start(s)
      const side = study === shorter ? 'L' : 'R'
      const moves = study === raised || study === shorter
      try {
        assert.equal(w.model.neq, 0)
        const z = w.at('loose0')[2]
        let contact = false,
          shelf = false,
          drift = 0
        let saved
        while (w.tick < s.duration) {
          w.step()
          if (w.tick >= 80)
            drift = Math.max(
              drift,
              Math.abs(w.at('p0_Hand_' + side)[0] / w.rigs[0].scale - sign(side) * 0.17),
            )
          const ids = w.model.geom_bodyid
          for (const hit of w.impacts) {
            const names = [w.names[ids[hit.a]], w.names[ids[hit.b]]]
            if (!names.some((n) => n.startsWith('p0_'))) continue
            if (names.includes('loose1')) shelf = true
            if (!names.includes('loose0')) continue
            assert(names.includes('p0_IndexTip_' + side) && hit.normalImpulse > 0)
            contact = true
            saved ??= w.save()
          }
        }
        assert.equal(contact, moves)
        assert.equal(shelf, study === original || study === far)
        assert(study === original ? drift > 0.2 : drift < 0.025)
        const travel = w.at('loose0')[2] - z
        assert(moves ? travel > 0.04 && travel < 0.07 : Math.abs(travel) < 0.001)
        assert(w.at('p0_Hips')[1] > 0.94 * w.rigs[0].scale)
        if (saved) {
          const restored = new PhysicalWorld(s.fixture, JSON.parse(JSON.stringify(saved)))
          try {
            restored.advance(s.duration - restored.tick)
            assert.deepEqual(restored.save(), w.save())
          } finally {
            restored.free()
          }
        }
      } finally {
        w.free()
      }
    }
})
