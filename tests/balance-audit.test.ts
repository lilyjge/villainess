import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PhysicalWorld } from '../src/physical/world.ts'
import { mj } from '../src/physical/mj.ts'
import { build } from '../src/physical/room.ts'
import { comparison, returnTrip } from '../src/content/balance.ts'
import { start } from '../src/content/physical.ts'
import { support } from '../src/physical/contact.ts'
import type { Fixture } from '../src/physical/schema.ts'
import type { MjData, MjModel } from '@mujoco/mujoco'

test('joint control can only affect the capped motors, including between ticks and after restore', (t) => {
  const fixture: Fixture = {
    name: 'Two bodies, different support',
    people: [
      { balance: 'joints', x: -1, z: 0, yaw: -0.6, scale: 0.94 },
      { balance: 'delayed', x: 1, z: 0, elevation: 0.21, fingers: true, eyes: true, senseDelay: 3 },
    ],
  }
  const ordinary = build({ ...fixture, people: fixture.people.map(({ balance, ...p }) => p) })
  let w = new PhysicalWorld(fixture)
  try {
    assert.equal(w.spec.xml, ordinary.xml)
    assert.equal(w.model.neq, 0)
    assert.equal(
      w.model.nu,
      w.rigs.reduce((n, r) => n + r.axes.length, 0),
    )
    const { mj_step1, mj_step2 } = mj
    const before = w.data.qpos.slice(),
      speed = w.data.qvel.slice()
    const friction = w.model.geom_friction.slice(),
      masses = w.model.body_mass.slice()
    const external = new Float64Array(w.data.xfrc_applied.length)
    const chest = w.body('p0_Chest')
    let checked = 0,
      loaded = 0,
      flight = 0,
      grounded = 0
    t.mock.method(mj, 'mj_step1', (m: MjModel, d: MjData) => {
      // Kinematics can renormalize quaternions between ticks.
      assert(d.qpos.every((v, i) => Math.abs(before[i] - v) < 1e-12))
      assert.deepEqual(d.qvel, speed)
      mj_step1(m, d)
      before.set(d.qpos)
      speed.set(d.qvel)
    })
    t.mock.method(mj, 'mj_step2', (m: MjModel, d: MjData) => {
      // Read immediately before MuJoCo integrates each substep, even if a
      // transient correction would have disappeared from the saved tick.
      assert.deepEqual(d.qpos, before)
      assert.deepEqual(d.qvel, speed)
      assert.deepEqual(m.geom_friction, friction)
      assert.deepEqual(m.body_mass, masses)
      const opt = m.opt
      assert.deepEqual(Array.from(opt.gravity), [0, -9.81, 0])
      opt.delete()
      assert(d.qfrc_applied.every((v) => v === 0))
      external.fill(0)
      if (w.tick >= 33 && w.tick < 37) {
        external.set([33, 0, 104], 6 * chest)
        loaded++
      }
      assert.deepEqual(d.xfrc_applied, external)
      for (const r of w.rigs) {
        for (const a of r.axes) assert(Math.abs(d.ctrl[a.u]) <= a.effort)
      }
      mj_step2(m, d)
      before.set(d.qpos)
      speed.set(d.qvel)
      for (const r of w.rigs) assert(d.qfrc_actuator.subarray(r.v, r.v + 6).every((v) => v === 0))
      if (w.tick < 5 && d.qfrc_constraint[w.rigs[1].v + 1] === 0) flight++
      if (d.qfrc_constraint[w.rigs[0].v + 1] > 10) grounded++
      checked++
    })
    w.disturb('p0_Chest', [33, 0, 104], 12, 33)
    assert(w.request(1, { kind: 'reach', side: 'R', wrist: [-0.18, 1.16, 0.31], duration: 75 }, 4))
    assert(w.request(0, { kind: 'step', left: 0, forward: 0.18, turn: 0, duration: 112 }, 52))
    let expected = 0
    for (let tick = 0; tick < 123; tick++) {
      if (tick === 35) {
        const saved = w.save()
        const next = new PhysicalWorld(fixture, saved)
        w.free()
        w = next
      }
      if (tick === 37) assert(w.cancelLoad(0))
      if (tick === 92) assert(w.cancel(1))
      w.step()
      expected += w.substeps
    }
    assert.equal(checked, expected)
    assert(grounded > 0 && flight > 0 && loaded > 0)
  } finally {
    w.free()
  }
})

test('a falling neighbour does not reach another participant in the step comparison', () => {
  const s = comparison()
  const w = start(s)
  try {
    const owner = Array.from(w.model.geom_bodyid, (id) => w.names[id].match(/^p(\d+)_/)?.[1])
    while (w.tick < s.duration) {
      w.step()
      for (const { a, b } of w.impacts)
        if (owner[a] && owner[b]) assert.equal(owner[a], owner[b], 'contact at ' + w.tick)
    }
    const p = s.fixture.people[2]
    const [x, y, z] = w.at('p2_Hips')
    assert(y > 0.94 && Math.abs(x - p.x) < 0.025 && Math.abs(z - p.z - 0.2) < 0.025)
    assert(w.at('p1_Hips')[1] < 0.4)
  } finally {
    w.free()
  }
})

test('the same return trip carries a heavier off-centre block on a less grippy floor', () => {
  for (const substeps of [12, 24]) {
    const s = returnTrip()
    const [board] = s.fixture.objects!
    s.fixture.floorMu = 0.57
    s.fixture.substeps = substeps
    const y = board.at[1] + board.size[1] / 2 + 0.02
    s.fixture.objects![1] = {
      size: [0.095, 0.04, 0.052],
      kg: 0.23,
      mu: 0.54,
      at: [board.at[0] + 0.035, y, board.at[2] + 0.015],
      orientation: [0, Math.sin(0.21), 0, Math.cos(0.21)],
    }
    const w = start(s)
    try {
      const [x, , z] = w.at('p0_Hips')
      w.advance(140)
      while (w.tick < s.duration) {
        w.step()
        assert(w.at('loose1')[1] > y + 0.08, 'load lost at tick ' + w.tick)
        if (w.tick === 300) assert(w.at('p0_Hips')[0] > x + 0.2)
      }
      const [endX, height, endZ] = w.at('p0_Hips')
      assert(height > 0.9 && Math.hypot(endX - x, endZ - z) < 0.1)
      assert.deepEqual(support(w, 1), ['loose0'])
      const hands = support(w, 0)
      for (const side of ['L', 'R'])
        assert(hands.some((name) => name === 'p0_Thumb_' + side || name === 'p0_Fingers_' + side))
    } finally {
      w.free()
    }
  }
})

test('a renamed room, a distant fixture and future commands cannot steer a current step', () => {
  function room(changed: boolean) {
    const w = new PhysicalWorld({
      name: changed ? 'Copper' : 'Indigo',
      people: [{ x: 0, z: 0, balance: 'joints', yaw: 0.8 }],
      objects: [{ at: [changed ? 2 : -2, 1, -3], size: [0.4, 2, 0.4], fixed: true }],
    })
    assert(w.request(0, { kind: 'step', forward: 0.26, left: 0, turn: 0.12, duration: 134 }, 18))
    if (changed) {
      assert(w.request(0, { kind: 'sit', amount: 1, duration: 36 }, 83))
      w.disturb('p0_Chest', [100, 0, 0], 6, 83)
    }
    return w
  }
  const a = room(false),
    b = room(true)
  try {
    while (a.tick < 83) {
      a.step()
      b.step()
      assert.deepEqual(a.data.ctrl, b.data.ctrl)
      assert.deepEqual(a.data.qpos, b.data.qpos)
    }
    a.step()
    b.step()
    assert.notDeepEqual(a.data.qpos, b.data.qpos)
  } finally {
    a.free()
    b.free()
  }
})
