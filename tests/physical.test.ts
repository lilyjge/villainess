import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PhysicalWorld } from '../src/physical/world.ts'
import { mj } from '../src/physical/mj.ts'
import { xyz, type Fixture } from '../src/physical/schema.ts'
const alone: Fixture = { name: 'Floor', people: [{ x: 0, z: 0 }] }
function check(f: Fixture, fn: (w: PhysicalWorld) => void) {
  const w = new PhysicalWorld(f)
  try {
    fn(w)
  } finally {
    w.free()
  }
}
test('the free pelvis stands on load-bearing soles at two scales', () => {
  check(
    {
      ...alone,
      people: [
        { x: 0, z: 0 },
        { x: 1, z: 0, scale: 0.93 },
      ],
    },
    (w) => {
      assert.equal(w.model.nv, 88)
      w.advance(120)
      for (const [i, r] of w.rigs.entries()) {
        assert.equal(r.axes.length, 38)
        const load = w.contacts
          .filter((c) => w.names[w.model.geom_bodyid[c.b]].startsWith('p' + i + '_'))
          .reduce((sum, c) => sum + c.force, 0)
        assert(Math.abs(load - 55.64 * 9.81 * r.scale ** 3) < 1, String(load))
        assert(Math.abs(xyz(w.data.site_xpos, r.eye)[1] - 1.596 * r.scale) < 0.006)
        assert.deepEqual([...w.data.qfrc_applied.slice(r.v, r.v + 3)], [0, 0, 0])
      }
    },
  )
})
test('velocity, effort and position drives yield, clamp, cancel, expire and log gaps', () => {
  check(alone, (w) => {
    const joint = 'elbow_R',
      axis = w.rigs[0].axes.find((a) => a.name === joint)!
    w.request(0, { kind: 'reach', side: 'R', wrist: [-0.17, 1.1, 0.38], duration: 75 })
    w.request(0, { kind: 'joint', joint, mode: 'effort', value: 1e6, duration: 5 }, 2)
    assert.equal(w.drive(0).goals[joint].source, 'reach')
    w.advance(3)
    assert.equal(w.data.actuator_force[axis.u], axis.effort)
    assert.equal(w.drive(0).goals.shoulder_R.source, 'reach')
    assert(w.cancel(1))
    assert.equal(w.drive(0).goals[joint].source, 'reach')
    w.request(0, { kind: 'joint', joint, mode: 'velocity', value: 5, cap: 0.75, duration: 3 })
    w.step()
    assert(Math.abs(w.data.ctrl[axis.u]) <= 0.75)
    w.advance(2)
    assert.equal(w.drive(0).goals[joint].source, 'reach')
    const before = w.save()
    assert(
      !w.request(0, { kind: 'joint', joint: 'missing', mode: 'position', value: 2, duration: 2 }),
    )
    assert.equal(w.gaps.length, 1)
    assert.deepEqual(w.save().state, before.state)
  })
})
test('a turning body in free flight has no upright aid, including beside a grounded body', () => {
  for (const substeps of [8, 16]) {
    check(
      {
        name: 'Flight',
        substeps,
        people: [
          { x: 0, z: 0, elevation: 1.25 },
          { x: 1.25, z: 0 },
        ],
      },
      (w) => {
        const [air, ground] = w.rigs
        const { data, model } = w
        const [x, y, z] = xyz(data.subtree_com, air.body)
        let assisted = false
        for (const actor of [0, 1])
          w.request(actor, { kind: 'step', left: 0.12, forward: 0.15, turn: 0.45, duration: 35 })
        for (let i = 0; i < 23; i++) {
          w.step()
          mj.mj_subtreeVel(model, data)
          assert.deepEqual(air.aid, [0, 0, 0])
          assert.deepEqual([...data.qfrc_applied.slice(air.v, air.v + 6)], Array(6).fill(0))
          if (Math.hypot(...ground.aid) > 1) assisted = true
          const t = w.tick / 60
          const [u, v, q] = xyz(data.subtree_linvel, air.body)
          const [a, b, c] = xyz(data.subtree_com, air.body)
          assert(Math.hypot(u, v + 9.81 * t, q) < 0.003)
          assert(Math.hypot(a - x, b - y + 4.905 * t * t, c - z) < 0.003)
          assert(Math.hypot(...xyz(data.subtree_angmom, air.body)) < 0.035)
        }
        assert(assisted)
      },
    )
  }
})
test('each hinge accepts an independent pulse with no writes to other controls', () => {
  check(alone, (w) => {
    w.request(0, { kind: 'off', system: 'posture', duration: 50 })
    for (const axis of w.rigs[0].axes) {
      w.request(0, { kind: 'joint', joint: axis.name, mode: 'effort', value: 0.1, duration: 1 })
      w.step()
      assert.equal(w.data.ctrl[axis.u], 0.1)
      assert.equal(w.data.ctrl.filter((x: number) => x !== 0).length, 1)
    }
  })
})
test('turn, sideways shuffle, forward walk and a physical seat', () => {
  for (const [left, forward, turn] of [
    [0.5, 0, 0],
    [0, 1, 0],
    [0, 0, 1.57],
  ]) {
    check(alone, (w) => {
      w.request(0, { kind: 'step', left, forward, turn, duration: 228 }, 30)
      w.advance(360)
      const [x, h, z] = w.at('p0_Hips')
      assert(h > 0.96 && Math.hypot(x - left, z - forward) < 0.12)
      assert(Math.abs(2 * Math.asin(w.orientation('p0_Hips')[1]) - turn) < 0.04)
    })
  }
  check({ ...alone, objects: [{ at: [0, 0.221, -0.37], size: [0.57, 0.442, 0.4] }] }, (w) => {
    w.request(0, { kind: 'sit', amount: 1, fade: 100, duration: 180 })
    w.request(0, { kind: 'sit', amount: 0, fade: 100, duration: 115 }, 180)
    w.advance(165)
    assert(w.at('p0_Hips')[1] < 0.55)
    assert(w.contacts.some((c) => w.names[w.model.geom_bodyid[c.b]] === 'loose0' && c.force > 100))
    w.advance(150)
    assert(w.at('p0_Hips')[1] > 0.95)
  })
})
test('recovery uses a real step and a large blow still causes a fall', () => {
  for (const [force, recover, stands] of [
    [560, 1, 1],
    [560, 0, 0],
    [710, 1, 0],
  ]) {
    check(alone, (w) => {
      if (!recover) w.request(0, { kind: 'off', system: 'recovery', duration: 240 })
      w.disturb('p0_Chest', [0, 0, force], 6, 18)
      w.advance(240)
      assert.equal(
        w.commands.some((c) => c.source === 'recovery'),
        !!recover,
      )
      assert.equal(w.at('p0_Hips')[1] > 0.9, !!stands)
    })
  }
})
test('restoring a mid-step command includes contacts and controller state', () => {
  check(alone, (w) => {
    w.request(0, { kind: 'step', left: 0, forward: 0.45, turn: 0.35, duration: 130 })
    w.advance(53)
    const save = JSON.parse(JSON.stringify(w.save()))
    const resumed = new PhysicalWorld(alone, save)
    try {
      for (let i = 0; i < 110; i++) {
        if (i === 20) {
          w.cancel(0)
          resumed.cancel(0)
        }
        w.step()
        resumed.step()
        assert.deepEqual(w.save(), resumed.save())
      }
    } finally {
      resumed.free()
    }
  })
})
test('a disabled or cancelled turn cannot rotate the body at expiry', () => {
  for (const mode of ['stride', 'cancel']) {
    check(alone, (w) => {
      w.request(0, { kind: 'step', turn: 1, left: 0, forward: 0, duration: 150 })
      if (mode === 'stride') w.request(0, { kind: 'off', system: 'stride', duration: 150 })
      w.advance(65)
      const at = w.drive(0).target
      if (mode === 'cancel') w.cancel(0)
      w.advance(135)
      assert(Math.abs(w.drive(0).target - at) < 0.0001)
      if (mode === 'stride') assert.equal(at, 0)
      else assert(at > 0.25 && at < 0.55)
    })
  }
})
test('a slight transverse push resolves a symmetric fall, mirrored impulses land on opposite sides', () => {
  const land = (lateral: number, substeps: number) => {
    const w = new PhysicalWorld({ ...alone, substeps })
    try {
      w.disturb('p0_Chest', [lateral, 0, 710], 6, 42)
      w.advance(235)
      const [x, y, z] = w.at('p0_Hips')
      assert(y < 0.15 && x * lateral > 0.03)
      return [x * lateral, y, z]
    } finally {
      w.free()
    }
  }
  const nominal = land(1, 8)
  for (const run of [land(-1, 8), land(1, 16), land(-1, 16)]) {
    assert(Math.hypot(...run.map((n, i) => n - nominal[i])) < 0.005)
  }
})
