import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { yaw, type Person } from '../src/physical/schema.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

function standing(t: TestContext, pose: Partial<Person> = {}, substeps = 12) {
  const people: Person[] = [{ x: 0, z: 0, balance: 'joints', ...pose }]
  const w = new PhysicalWorld({ name: 'Floor', people, substeps })
  t.after(() => w.free())
  return w
}

test('a direct leg command overrides feedback regardless of its label, and all motors can stop', (t) => {
  const w = standing(t)
  w.advance(12)
  w.request(0, { kind: 'step', left: 0, forward: 0.14, turn: 0, duration: 66 })
  const joint = 'hip_L'
  const axis = w.rigs[0].axes.find((a) => a.name === joint)!
  for (const mode of ['position', 'velocity', 'effort'] as const) {
    w.request(0, { kind: 'joint', joint, mode, value: 0.5, source: 'step', cap: 0.05, duration: 6 })
    w.advance(6)
    assert(Math.abs(w.data.ctrl[axis.u]) <= 0.05)
  }
  assert.equal(w.drive(0).goals[joint].manual, undefined)
  w.request(0, { kind: 'off', system: 'motors', duration: 5 })
  assert(!w.drive(0).balance)
  w.advance(5)
  assert(w.data.ctrl.every((v: number) => v === 0))
  assert(w.drive(0).balance)
})

test('zero motion is quiet, and switching balance off reproduces the unassisted stride', (t) => {
  const a = standing(t)
  const b = standing(t)
  a.request(0, { kind: 'step', left: 0, forward: 0, turn: 0, duration: 32 })
  for (const w of [a, b]) w.advance(32)
  assert.deepEqual(a.save().state, b.save().state)
  const initial = standing(t, { balance: 'off' })
  const suspended = standing(t)
  suspended.request(0, { kind: 'off', system: 'balance', duration: 40 })
  for (const w of [initial, suspended]) {
    assert(!w.drive(0).balance)
    w.request(0, { kind: 'step', left: 0.05, forward: 0.19, turn: 0.25, duration: 72 })
    w.advance(40)
  }
  assert.deepEqual(initial.save().state, suspended.save().state)
})

test('a forward reach survives an oblique push and settles near the original footholds', (t) => {
  const heading = -0.9
  const w = standing(t, { scale: 1.07, yaw: heading, pose: { bend: 0.12 } })
  const local = (part: string) => yaw(w.at('p0_' + part), -heading)
  for (const side of ['L', 'R'] as const) {
    const wrist = [side === 'L' ? 0.17 : -0.17, 1.25, 0.46] as [number, number, number]
    w.request(0, { kind: 'reach', side, wrist, fade: 32, duration: 200 }, 15)
  }
  w.disturb('p0_Chest', yaw([64, 0, 125], heading), 6, 35)
  w.advance(60)
  assert(local('Hips')[2] > 0.04)
  w.advance(120)
  assert(local('Hips')[1] > 1 && Math.abs(local('Hips')[2]) < 0.03)
  for (const side of ['L', 'R']) {
    assert(local('Hand_' + side)[2] > 0.45)
    assert(Math.abs(local('Foot_' + side)[2]) < 0.005)
  }
  assert.equal(w.commands.length, 2)
})

test('a scaled, rotated body lifts both feet in turn, lands, and stops at two rates', (t) => {
  const heading = 1.17
  const scale = 0.91
  for (const rate of [12, 24]) {
    const w = standing(t, { yaw: heading, scale }, rate)
    w.request(0, { kind: 'step', left: 0, forward: 0.34, turn: 0, duration: 102 }, 30)
    const local = (name: string) => yaw(w.at('p0_' + name), -heading)
    const feet = ['Foot_L', 'Foot_R']
    const lifted = new Set<string>()
    for (let n = 0; n < 238; n++) {
      w.step()
      assert(local('Hips')[1] > 0.9 * scale)
      for (const [i, foot] of feet.entries())
        if (local(foot)[1] > 0.11 * scale && local(feet[1 - i])[1] < 0.087 * scale) lifted.add(foot)
    }
    assert.equal(lifted.size, 2)
    for (const part of ['Hips', ...feet]) assert(Math.abs(local(part)[2] - 0.34) < 0.03)
    for (const foot of feet) assert(Math.abs(local(foot)[1] - 0.081 * scale) < 0.002)
    assert(Math.abs(local('Hips')[0]) < 0.02)
    assert(Math.hypot(w.data.qvel[0], w.data.qvel[2]) < 0.02)
    assert.equal(w.commands.length, 1)
  }
})

test('slow sidesteps with both arms extended keep the pelvis upright on the return', (t) => {
  const heading = 0.64
  const w = standing(t, { yaw: heading })
  for (const side of ['L', 'R'] as const) {
    const wrist = [side === 'L' ? 0.175 : -0.175, 1.3, 0.448] as [number, number, number]
    w.request(0, { kind: 'reach', side, wrist, fade: 42, duration: 500 })
  }
  const step = { kind: 'step', forward: 0, turn: 0, duration: 157 } as const
  w.request(0, { ...step, left: 0.24 }, 70)
  w.request(0, { ...step, left: -0.24 }, 250)
  for (let i = 0; i < 490; i++) {
    w.step()
    const [qx, , qz] = w.orientation('p0_Hips')
    assert(2 * Math.asin(Math.hypot(qx, qz)) < 0.075)
    const [x, , z] = yaw(w.at('p0_Hips'), -heading)
    assert(Math.abs(z) < 0.06)
    if (w.tick === 245) assert(Math.abs(x - 0.24) < 0.03)
    if (w.tick === 490) assert(Math.abs(x) < 0.03)
  }
  for (const side of ['L', 'R']) assert(yaw(w.at('p0_Hand_' + side), -heading)[2] > 0.38)
  assert.equal(w.commands.length, 4)
})

test('a turn rotates the body, and cancelling the next turn drops its remaining target', (t) => {
  const w = standing(t)
  const turn = { kind: 'step', left: 0, forward: 0, turn: 0.95, duration: 125 } as const
  w.request(0, turn)
  w.advance(195)
  const [x, y, z, a] = w.orientation('p0_Hips')
  const actual = Math.atan2(2 * (x * z + a * y), 1 - 2 * (x * x + y * y))
  assert(Math.abs(actual - turn.turn) < 0.08)
  assert(Math.hypot(w.at('p0_Hips')[0], w.at('p0_Hips')[2]) < 0.05)
  w.request(0, { ...turn, turn: -0.95 })
  w.advance(48)
  const target = w.drive(0).target
  assert(w.cancel(1))
  assert(!w.drive(0).swing)
  w.advance(80)
  assert.equal(w.drive(0).target, target)
  assert(w.at('p0_Hips')[1] > 0.9)
})

test('a recorded recovery catches a chest push, while disabling it or pushing harder allows a fall', (t) => {
  const w = standing(t)
  w.disturb('p0_Chest', [0, 0, 230], 6, 30)
  w.advance(50)
  assert.equal(w.commands[0].source, 'recovery')
  const saved = JSON.parse(JSON.stringify(w.save()))
  const replay = new PhysicalWorld(saved.fixture, saved)
  t.after(() => replay.free())
  w.advance(170)
  replay.advance(170)
  assert.deepEqual(replay.save(), w.save())
  assert.equal(w.commands.length, 1)
  assert(w.at('p0_Hips')[1] > 0.95 && w.at('p0_Hips')[2] > 0.15)
  for (const force of [230, 300]) {
    const trial = standing(t)
    if (force === 230) trial.request(0, { kind: 'off', system: 'recovery', duration: 220 })
    trial.disturb('p0_Chest', [0, 0, force], 6, 30)
    trial.advance(220)
    if (force === 230) assert(!trial.commands.some((c) => c.source === 'recovery'))
    assert(trial.at('p0_Hips')[1] < 0.35)
  }
})

test('side pushes produce opposite recovery steps and settle on both sides', (t) => {
  for (const sign of [-1, 1]) {
    const w = standing(t)
    w.disturb('p0_Chest', [sign * 220, 0, 0], 6, 30)
    w.advance(220)
    const step = w.commands[0]
    assert(step.kind === 'step' && step.source === 'recovery' && sign * step.left > 0.1)
    assert(sign * w.at('p0_Hips')[0] > 0.1)
    assert(w.at('p0_Hips')[1] > 0.95)
  }
})
