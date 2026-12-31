// Independent mechanics checks. These use exactly the same compiler and
// stepping path as a populated palace, without motors or a graphics context.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PhysicalWorld } from '../src/physical/world.ts'
import { start, trayPass } from '../src/content/physical.ts'
import { mj } from '../src/physical/mj.ts'
import { incline, impact } from '../src/content/mechanics.ts'
import { hz, type ObjectSetup, type Vec } from '../src/physical/schema.ts'

const g = 9.81
test('the measured world forces and couples agree with mj_contactForce on every contact axis', () => {
  const w = start(trayPass())
  const buffer = new mj.DoubleBuffer(6)
  try {
    w.advance(201)
    const { data, model } = w
    const opt = model.opt
    assert.equal(opt.cone, mj.mjtCone.mjCONE_ELLIPTIC.value)
    opt.delete()
    const dimensions = new Set<number>()
    const list = data.contact
    let index = 0
    for (let i = 0; i < list.size(); i++) {
      mj.mj_contactForce(model, data, i, buffer)
      const native = buffer.GetView()
      if (native[0] <= 0.005) continue
      const pulse = w.contacts[index++]
      const c = list.get(i)!
      dimensions.add(c.dim)
      assert.deepEqual([pulse.a, pulse.b], [c.geom1, c.geom2])
      const f = c.frame
      for (let k = 0; k < 6; k++) {
        const v = k < 3 ? pulse.vector : pulse.torque
        const j = 3 * (k % 3)
        close(f[j] * v[0] + f[j + 1] * v[1] + f[j + 2] * v[2], native[k])
      }
      c.delete()
    }
    list.delete()
    assert.deepEqual([...dimensions].sort(), [3, 4, 6])
    assert.equal(index, w.contacts.length)
  } finally {
    buffer.delete()
    w.free()
  }
})
const sphere = (at: Vec, kg = 1, velocity?: Vec): ObjectSetup => ({
  shape: 'sphere',
  size: [0.1, 0.1, 0.1],
  at,
  kg,
  velocity,
})
function close(a: number, b: number, tolerance = 1e-9) {
  assert(Math.abs(a - b) < tolerance, a + ' vs ' + b + ' within ' + tolerance)
}
function run(objects: ObjectSetup[], check: (w: PhysicalWorld) => void, steps = [4, 8]) {
  for (const substeps of steps) {
    const w = new PhysicalWorld({ name: 'Mechanics', people: [], objects, substeps, refine: false })
    try {
      check(w)
    } finally {
      w.free()
    }
  }
}
test('gravity, orientation and spin follow a free joint with no hidden accelerations', () => {
  const r = Math.SQRT1_2
  const ball = sphere([0, 3, 0], 2, [1.5, 0.25, -0.8])
  ball.orientation = [0, r, 0, r]
  ball.spin = [0, 3, 0]
  run([ball], (w) => {
    const id = w.body('loose0')
    close(w.model.body_inertia[3 * id], 0.4 * 2 * 0.05 ** 2)
    const dt = 1 / (w.spec.substeps * hz)
    for (let k = 1; k <= 30; k++) {
      w.step()
      assert.equal(w.impacts.length, 0)
      const t = k / hz
      const [x, y, z] = w.at('loose0')
      close(x, 1.5 * t)
      close(z, -0.8 * t)
      close(w.data.qvel[1], 0.25 - g * t)
      // Semi-implicit update sums end-of-step velocities.
      close(y, 3 + 0.25 * t - 0.5 * g * t * (t + dt))
      close(w.orientation('loose0')[1], Math.sin(Math.PI / 4 + 1.5 * t))
    }
  })
})
test('normal and grazing impacts conserve momentum, and measured force and torque integrate to the change', () => {
  for (const offset of [0, 0.04]) {
    const objects = [sphere([-0.2, 2, 0], 1, [3, 0, 0]), sphere([0.2, 2, offset], 0.6, [-1, 0, 0])]
    run(objects, (w) => {
      function state(i: number) {
        const [x, , z] = w.at('loose' + i)
        const mass = objects[i].kg!,
          inertia = 0.4 * mass * 0.05 ** 2
        const [vx, vy, vz, , wy] = w.data.qvel.slice(i * 6, i * 6 + 6)
        return {
          p: [mass * vx, mass * vy, mass * vz],
          angular: mass * (z * vx - x * vz) + inertia * wy,
          energy: 0.5 * (mass * (vx * vx + vz * vz) + inertia * wy * wy),
        }
      }
      let seen = false
      for (let tick = 0; tick < 18; tick++) {
        const before = [state(0), state(1)]
        w.step()
        for (const i of [0, 1]) {
          const after = state(i)
          const p = [...before[i].p]
          p[1] -= (objects[i].kg! * g) / hz
          let angular = before[i].angular
          for (const c of w.impacts) {
            seen = true
            const sign = w.model.geom_bodyid[c.b] === w.body('loose' + i) ? 1 : -1
            for (let k = 0; k < 3; k++) p[k] += sign * c.impulse[k]
            angular += sign * c.moment[1]
            assert(c.normalImpulse > 0 && c.peak > 0 && c.first <= c.last)
          }
          for (let k = 0; k < 3; k++) close(after.p[k], p[k])
          close(after.angular, angular)
        }
        close(state(0).p[0] + state(1).p[0], 2.4)
        close(state(0).p[2] + state(1).p[2], 0)
        close(state(0).angular + state(1).angular, -offset * 0.6)
      }
      assert(seen)
      assert(state(0).energy + state(1).energy < 4.8)
      assert.equal(Math.abs(w.data.qvel[4]) > 0.5, offset !== 0)
      assert.equal(Math.abs(w.data.qvel[2]) > 0.1, offset !== 0)
    })
  }
})
test('a brief force does not vanish from a tick ending without pressure, including after restore', () => {
  run([sphere([0, 1, 0], 1, [2, 0, 0]), sphere([0.11, 1, 0], 1, [-2, 0, 0])], (w) => {
    let found = false
    for (let i = 0; i < 5; i++) {
      w.step()
      if (w.impacts.length && !w.contacts.length) {
        const hit = w.impacts[0]
        assert(hit.last < w.spec.substeps - 1)
        assert(Math.abs(hit.impulse[0]) > 1e-6)
        const copy = new PhysicalWorld(w.fixture, JSON.parse(JSON.stringify(w.save())))
        try {
          assert.deepEqual(copy.impacts, w.impacts)
          w.advance(4)
          copy.advance(4)
          assert.deepEqual(copy.save(), w.save())
        } finally {
          copy.free()
        }
        found = true
        break
      }
    }
    assert(found)
  })
})
test('a compound keeps its centre of mass and parallel-axis inertia in the solver', () => {
  run(
    [
      {
        size: [0.1, 0.1, 0.1],
        kg: 2,
        at: [0, 2, 0],
        pieces: [{ size: [0.1, 0.1, 0.1], kg: 1, at: [0.3, 0, 0] }],
      },
    ],
    (w) => {
      const id = w.body('loose0'),
        k = 3 * id
      close(w.model.body_mass[id], 3)
      close(w.model.body_ipos[k], 0.1)
      const inertia = Array.from<number>(w.model.body_inertia.slice(k, k + 3)).sort((a, b) => a - b)
      close(inertia[0], 0.005)
      close(inertia[1], 0.005 + 2 * 0.1 ** 2 + 0.2 ** 2)
      close(inertia[2], inertia[1])
    },
  )
})
test('slip distance follows Coulomb friction without a false launch, across materials and rates', () => {
  for (const mu of [0.2, 0.6, 0.9])
    for (const substeps of [8, 16]) {
      const w = new PhysicalWorld({
        name: 'Slide',
        people: [],
        substeps,
        objects: [
          { at: [0, 0.05, 0], size: [0.28, 0.1, 0.28], mu: mu ** 2, kg: 1, velocity: [2, 0, 0] },
        ],
      })
      try {
        for (let tick = 1; tick <= 90; tick++) {
          w.step()
          close(w.at('loose0')[1], 0.05, 0.0005)
          close(w.data.qvel[0], Math.max(0, 2 - (g * mu * tick) / hz), 0.07)
          for (const c of w.contacts) {
            close(c.mu, mu)
            close(c.vector[1], c.force)
            assert(Math.hypot(c.vector[0], c.vector[2]) <= mu * c.force + 1e-6)
          }
        }
        close(w.at('loose0')[0], 2 / (mu * g), 0.002)
        close(w.data.qvel[0], 0, 0.001)
      } finally {
        w.free()
      }
    }
})
test('the measured threshold separates a static load from one that slides', () => {
  for (const f of [5.5, 7]) {
    run(
      [{ at: [0, 0.05, 0], size: [0.28, 0.1, 0.28], mu: 0.36, kg: 1 }],
      (w) => {
        w.advance(30)
        w.disturb('loose0', [f, 0, 0], 60)
        w.advance(60)
        const a = Math.max(f - 0.6 * g, 0)
        close(w.data.qvel[0], a, a ? 0.06 : 0.001)
        close(w.at('loose0')[0], 0.5 * a, a ? 0.05 : 0.001)
      },
      [8, 16],
    )
  }
})
test('a solid sphere spun up by sliding approaches rolling speed', () => {
  run(
    [sphere([0, 0.05, 0], 1, [2, 0, 0])],
    (w) => {
      w.advance(12)
      // Friction supplies both linear and angular impulse, I = 2mr²/5.
      close(w.data.qvel[0], (2 * 5) / 7, 0.025)
      close(w.data.qvel[0] + 0.05 * w.data.qvel[5], 0, 0.01)
    },
    [8, 16],
  )
})
test('a thin barrier catches a fast small sphere between discrete poses', () => {
  const ball = sphere([-0.037, 0.9, 0], 0.01, [27, 0, 0])
  ball.size = [0.012, 0.012, 0.012]
  run(
    [ball, { size: [0.005, 0.7, 0.7], fixed: true, at: [0, 0.9, 0] }],
    (w) => {
      w.step()
      assert(w.impacts.length > 0)
      assert(w.at('loose0')[0] < -0.007)
      assert(w.data.qvel[0] < 0.1)
      w.advance(6)
      assert(w.at('loose0')[0] < -0.007)
    },
    [8],
  )
})
test('predicted collisions transfer momentum without reporting fictitious overlap', () => {
  // Control the step size here to exercise the native swept contacts.
  // Compare to the actual sphere-plane gap at each solver evaluation.
  const ball = sphere([-0.13, 0.9, 0], 0.01)
  ball.size = [0.012, 0.012, 0.012]
  run(
    [ball, { size: [0.005, 0.7, 0.7], fixed: true, at: [0, 0.9, 0] }],
    (w) => {
      const d = new mj.MjData(w.model)
      try {
        const force = 120
        d.xfrc_applied[w.body('loose0') * 6] = force
        let depth = 0,
          synthetic = 0
        for (let i = 0; i < w.substeps; i++) {
          depth = Math.max(depth, d.qpos[0] + 0.006 + 0.0025)
          mj.mj_step(w.model, d)
          const contacts = d.contact
          for (let j = 0; j < contacts.size(); j++) {
            const c = contacts.get(j)!
            synthetic = Math.max(synthetic, -c.dist)
            c.delete()
          }
          contacts.delete()
        }
        assert(synthetic > 0.1 && depth > 0 && depth < 0.003)
        w.disturb('loose0', [force, 0, 0])
        w.step()
        const [hit] = w.impacts
        close(hit.depth, depth)
        close(w.data.qvel[0], d.qvel[0])
        close(Math.abs(hit.impulse[0]), force / hz - ball.kg! * d.qvel[0])
      } finally {
        d.delete()
      }
    },
    [96],
  )
})
test('abrupt pushes from rest keep a sphere, cylinder and block on the near side of a thin panel', () => {
  // 972 combinations, including the 120 N pulse which previously pushed
  // the 10 g sphere through the panel before the next tick could refine.
  for (const shape of ['sphere', 'cylinder', undefined] as const)
    for (const substeps of [4, 8, 12, 16, 24, 32])
      for (const force of [12, 16, 24, 48, 72, 120, 200, 500, 1000])
        for (const x of [-0.013, -0.02, -0.037, -0.095, -0.13, -0.155]) {
          const w = new PhysicalWorld({
            name: 'Sudden push',
            people: [],
            substeps,
            objects: [
              { shape, size: [0.012, 0.012, 0.012], kg: 0.01, at: [x, 0.9, 0] },
              { fixed: true, size: [0.005, 0.7, 0.7], at: [0, 0.9, 0] },
            ],
          })
          try {
            w.disturb('loose0', [force, 0, 0])
            w.step()
            const details = [shape ?? 'block', substeps, force, x].join(' / ')
            assert(w.substeps > substeps, details)
            assert.equal(w.impacts.length, 1, details)
            const [hit] = w.impacts
            assert(hit.depth < 0.004 && w.at('loose0')[0] < -0.0075, details)
            close(Math.abs(hit.impulse[0]), force / hz - 0.01 * w.data.qvel[0], 1e-7)
          } finally {
            w.free()
          }
        }
})
test('restoring a rapid impact preserves pair settings and restores normal compliance at rest', () => {
  const w = new PhysicalWorld({
    name: 'Brief push',
    people: [],
    objects: [
      { shape: 'sphere', size: [0.012, 0.012, 0.012], kg: 0.01, at: [-0.13, 0.9, 0] },
      { fixed: true, size: [0.005, 0.7, 0.7], at: [0, 0.9, 0] },
    ],
  })
  try {
    const original = w.model.pair_solref.slice()
    w.disturb('loose0', [120, 0, 0])
    w.step()
    assert(w.pairTimes.length > 0 && w.substeps === 32 * w.spec.substeps)
    const restored = new PhysicalWorld(w.fixture, JSON.parse(JSON.stringify(w.save())))
    try {
      assert.deepEqual(restored.model.pair_solref, w.model.pair_solref)
      assert.deepEqual(restored.save(), w.save())
      w.advance(5)
      restored.advance(5)
      assert.deepEqual(restored.save(), w.save())
      assert.deepEqual(restored.model.pair_solref, original)
      assert.equal(w.substeps, w.spec.substeps)
    } finally {
      restored.free()
    }
  } finally {
    w.free()
  }
})
test('adaptive steps preserve impact timing, vertical impulse, rest height and midair replay', () => {
  for (const h of [0.2, 1.25, 2]) {
    const w = new PhysicalWorld({ name: 'Drop', people: [], objects: [sphere([0, 0.05 + h, 0])] })
    try {
      let impulse = 0,
        first = 0,
        overlap = 0
      const saveAt = Math.floor(0.84 * Math.sqrt((2 * h) / g) * hz)
      let save: ReturnType<PhysicalWorld['save']> | undefined
      for (let i = 0; i < 90; i++) {
        w.step()
        if (w.tick === saveAt) save = w.save()
        for (const c of w.impacts) {
          first ||= (w.tick - 1 + c.first / w.substeps) / hz
          overlap = Math.max(overlap, c.depth)
          impulse += c.impulse[1] * (w.model.geom_bodyid[c.b] === 1 ? 1 : -1)
        }
        close(w.data.qvel[1], impulse - (w.tick * g) / hz)
      }
      assert(save && save.substeps > w.spec.substeps)
      const copy = new PhysicalWorld(w.fixture, JSON.parse(JSON.stringify(save)))
      try {
        copy.advance(w.tick - copy.tick)
        assert.deepEqual(copy.save(), w.save())
      } finally {
        copy.free()
      }
      close(first, Math.sqrt((2 * h) / g), 0.002)
      assert(overlap < 0.006)
      assert.equal(w.substeps, w.spec.substeps)
      close(w.at('loose0')[1], 0.05, 0.0001)
      close(w.data.qvel[1], 0, 0.0001)
    } finally {
      w.free()
    }
  }
})
test('incline acceleration reflects shape inertia, static friction and slip', () => {
  const angle = 0.275
  const gravityAlong = g * Math.sin(angle)
  for (const slick of [false, true])
    for (const substeps of [8, 16]) {
      const s = incline(slick)
      s.fixture.substeps = substeps
      const w = start(s)
      try {
        const at = (i: number) => w.at('loose' + i)[0]
        const startX = at(0)
        assert.equal(w.commands.length + w.loads.length, 0)
        w.advance(48)
        // s = at²/2, with rolling inertia mr² times 2/5 or 1/2.
        const acceleration = (i: number) => (2 * (at(i) - startX)) / (Math.cos(angle) * 0.8 ** 2)
        close(acceleration(0), (gravityAlong * 5) / 7, 0.025)
        close(acceleration(1), (gravityAlong * 2) / 3, 0.025)
        const expected = gravityAlong - g * Math.sqrt(0.025 * 0.62) * Math.cos(angle)
        close(acceleration(2), slick ? expected : 0, slick ? 0.08 : 0.002)
        w.advance(108)
        close(at(0), at(1), 0.001)
        if (slick) close(at(2), at(0), 0.001)
        else close(at(2), startX, 0.001)
      } finally {
        w.free()
      }
    }
})
test('the moving ball reacts to a free torso, only the heavier impact upsets the stance', () => {
  for (const heavy of [false, true]) {
    const s = impact(heavy)
    const w = start(s)
    try {
      const ball = w.body('loose0'),
        chest = w.body('p0_Chest')
      w.advance(23)
      assert.equal(w.loads.length, 0)
      const velocity = w.data.qvel[2]
      close(velocity, -3)
      let impulse = 0
      for (let i = 0; i < 9; i++) {
        w.step()
        for (const c of w.impacts) {
          const a = w.model.geom_bodyid[c.a],
            b = w.model.geom_bodyid[c.b]
          if (a === ball && b === chest) impulse -= c.impulse[2]
          if (b === ball && a === chest) impulse += c.impulse[2]
        }
      }
      assert(impulse > 0)
      close(impulse, (w.data.qvel[2] - velocity) * w.model.body_mass[ball], 1e-5)
      w.advance(s.duration - w.tick)
      assert.equal(w.at('p0_Hips')[1] < 0.25, heavy)
      assert(w.commands.every((c) => c.kind === 'off'))
    } finally {
      w.free()
    }
  }
})
