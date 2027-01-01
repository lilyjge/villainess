import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PhysicalWorld } from '../src/physical/world.ts'

const both = (joints: string[]) =>
  ['L', 'R'].flatMap((side) => joints.map((joint) => joint + '_' + side))
const shared = [
  'bend',
  'lean',
  'twist',
  'pitch',
  'tilt',
  'look',
  ...both([
    'toe',
    'ankle',
    'ankleRoll',
    'knee',
    'hipTurn',
    'hipRoll',
    'hip',
    'wrist',
    'wristRoll',
    'elbow',
    'pronate',
    'spread',
    'shoulder',
    'twist',
  ]),
]
const digits = ['thumb', 'index', 'middle', 'ring', 'little']
const detailed = { eyes: true, fingers: true }

test('the two models share 34 drives and correctly route both hands and the eye pair', (t) => {
  const w = new PhysicalWorld({
    name: 'Motor map',
    people: [
      { x: -1, z: 0 },
      { x: 1, z: 0, ...detailed },
    ],
  })
  t.after(() => w.free())
  const [grouped, full] = w.rigs
  assert.deepEqual(
    grouped.axes.map((a) => a.name).sort(),
    [...shared, ...both(['thumb', 'curl'])].sort(),
  )
  const hand = digits.flatMap((d) => [d, d + 'Spread', d + 'Tip'])
  assert.deepEqual(
    full.axes.map((a) => a.name).sort(),
    [...shared, ...both(hand), 'eyePitch', 'eyeYaw'].sort(),
  )
  const m = w.model
  assert.equal(m.nu, 38 + 66)
  assert.equal(new Set(w.rigs.flatMap((r) => r.axes.map((a) => a.u))).size, m.nu)
  assert(Math.abs(full.weight - grouped.weight) < 1e-9)
  for (const [i, r] of w.rigs.entries()) {
    for (const a of r.axes) {
      const child = m.jnt_bodyid[a.j]
      assert.equal(m.actuator_trnid[2 * a.u], a.j)
      assert.equal(w.names[child], 'p' + i + '_' + a.child)
      assert.equal(w.names[m.body_parentid[child]], 'p' + i + '_' + a.parent)
      assert.deepEqual([...m.jnt_axis.subarray(3 * a.j, 3 * a.j + 3)], a.direction)
      assert.deepEqual([...m.jnt_range.subarray(2 * a.j, 2 * a.j + 2)], a.range)
      assert.deepEqual(
        [...m.actuator_ctrlrange.subarray(2 * a.u, 2 * a.u + 2)],
        [-a.effort, a.effort],
      )
    }
  }
  for (const name of shared) {
    const settings = w.rigs.map((r) => {
      const { j, q, v, u, ...axis } = r.axes.find((a) => a.name === name)!
      return axis
    })
    assert.deepEqual(settings[0], settings[1])
  }
})

test('each direct drive wins over coordinated motion and feedback until cancelled', () => {
  for (const options of [{}, detailed]) {
    const w = new PhysicalWorld({
      name: 'Priority',
      people: [{ x: 0, z: 0, ...options, balance: 'delayed' }],
    })
    try {
      const duration = 300
      assert(w.request(0, { kind: 'sit', amount: 0.04, duration }))
      assert(w.request(0, { kind: 'gaze', pitch: 0.08, yaw: 0.2, duration }))
      for (const side of ['L', 'R'] as const) {
        const x = side === 'L' ? 0.24 : -0.24
        assert(w.request(0, { kind: 'reach', side, wrist: [x, 0.84, 0.05], high: true, duration }))
        assert(w.request(0, { kind: 'grip', side, strength: 0.3, duration }))
      }
      const baseline = w.drive(0).goals
      for (const a of w.rigs[0].axes) {
        const joint = a.name,
          cap = a.effort * 0.03
        for (const mode of ['position', 'velocity', 'effort'] as const) {
          const command = w.commands.length
          const value = mode === 'position' ? a.rest + 0.02 : mode === 'velocity' ? 1 : 2 * a.effort
          assert(w.request(0, { kind: 'joint', joint, mode, value, cap, duration: 5 }))
          const goal = w.drive(0).goals[joint]
          assert(goal.manual && goal.mode === mode && goal.cap === cap)
          w.step()
          assert(w.at('p0_Hips')[1] > 0.85, 'remain standing through the overrides')
          const actual = w.data.actuator_force[a.u]
          assert(Math.abs(actual) <= cap, joint)
          if (mode === 'effort') assert.equal(actual, cap, joint)
          assert(w.cancel(command))
          assert.deepEqual(w.drive(0).goals[joint], baseline[joint], joint)
        }
      }
    } finally {
      w.free()
    }
  }
})

test('suspending posture respects manual and coordinated orders even when labelled posture', (t) => {
  const w = new PhysicalWorld({ name: 'Source labels', people: [{ x: 0, z: 0, ...detailed }] })
  t.after(() => w.free())
  const options = { source: 'posture', duration: 6 }
  assert(w.request(0, { kind: 'off', system: 'posture', duration: 6 }))
  for (const joint of ['eyePitch', 'look', 'indexTip_R']) {
    assert(w.request(0, { kind: 'joint', joint, mode: 'effort', value: 0.01, ...options }))
  }
  assert(w.request(0, { kind: 'gaze', yaw: -0.2, pitch: 0.1, ...options }))
  assert(w.request(0, { kind: 'grip', side: 'R', strength: 0.6, ...options }))
  w.step()
  const force = (name: string) =>
    w.data.actuator_force[w.rigs[0].axes.find((a) => a.name === name)!.u]
  for (const joint of ['eyePitch', 'look', 'indexTip_R']) assert.equal(force(joint), 0.01)
  for (const joint of ['pitch', 'middleTip_R']) assert.notEqual(force(joint), 0)
  assert.equal(force('eyeYaw'), 0)
  for (const index of [1, 2, 3]) assert(w.cancel(index))
  const goals = w.drive(0).goals
  assert.equal(goals.look.value, -0.2)
  assert.equal(goals.indexTip_R.value, 0.104)
  const tip = w.joint('p0_indexTip_R')
  w.step()
  assert.equal(force('eyePitch'), 0)
  // A position servo may already be braking by the last substep.
  assert(w.joint('p0_look') < 0 && w.joint('p0_indexTip_R') > tip)
  assert(w.request(0, { kind: 'off', system: 'motors', duration: 2 }))
  w.step()
  assert(w.data.actuator_force.every((nm) => nm === 0))
})
