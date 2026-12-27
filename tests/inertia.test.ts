import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion } from 'three'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { oscillator, type Oscillation } from '../src/core/oscillator.ts'
import { World } from '../src/world/world.ts'
import { skin } from '../src/world/surfaces.ts'
import { atEquilibrium, advanceInertia, bank, lag, validInertia } from '../src/world/inertia.ts'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'

const room = {
  floor: { left: -12, right: 12, near: 12, far: -12 },
  people: [{ id: 'self', x: 0, z: 0, yaw: 0 }],
  cases: [],
  panels: [],
  items: [],
  tables: [],
  momentum: true,
  pivots: true,
  inertia: true,
  planted: true,
  balanced: true,
  eyeHead: true,
  responsive: true,
}

test('a constant drive gives the same result over one second or sixty steps, including critical damping', () => {
  for (const damping of [0, 0.12, 0.9, 1]) {
    const q: Oscillation = [0.01, 0.31],
      check: Oscillation = [...q]
    const tick = oscillator(4.6, damping, 1 / 60)
    for (let i = 0; i < 60; i++) tick(q, -1.82)
    oscillator(4.6, damping, 1)(check, -1.82)
    assert.ok(Math.abs(q[0] - check[0]) < 1e-13 && Math.abs(q[1] - check[1]) < 1e-13)
  }
  const cycle: Oscillation = [0.2, 0]
  oscillator(Math.PI, 0, 0.5)(cycle, 0)
  assert.ok(Math.abs(cycle[0]) < 1e-12)
  assert.ok(Math.abs(cycle[1] + Math.PI * 0.2) < 1e-12)
  assert.throws(() => oscillator(1, -0.1, 0.1))
})

test('lean into a moving curve, let the cloth trail outside, then settle in world space', () => {
  for (const sign of [-1, 1])
    for (const speed of [0.65, 1.3]) {
      const inertia = atEquilibrium()
      const radius = 1.3,
        rate = (sign * speed) / radius
      const velocity = (yaw: number) => ({ x: speed * Math.sin(yaw), z: speed * Math.cos(yaw) })
      for (let i = 0; i < 360; i++) {
        const yaw = (i * rate) / 60
        advanceInertia(inertia, velocity(yaw), velocity(yaw + rate / 60), rate, rate)
        assert.ok(validInertia(inertia))
      }
      const p = { inertia, yaw: 6 * rate }
      const inward = -sign * bank(p)!.roll
      const outward = -sign * lag(p)!.roll
      assert.ok(inward > 0.01 && outward > 0.004)
      assert.ok(Math.abs(inward - 0.43 * Math.atan((speed * speed) / radius / 9.81)) < 0.002)
      for (let i = 0; i < 240; i++) advanceInertia(inertia, { x: 0, z: 0 }, { x: 0, z: 0 }, 0, 0)
      assert.deepEqual(inertia, atEquilibrium())
    }
})

test('starting, braking, and turning in place have distinct responses and survive a seek', () => {
  const day = new World(room),
    p = day.body('self')
  day.enqueue(p.id, { action: 'walk', to: { x: 0, z: 1.5 } })
  day.advance(28)
  assert.ok(bank(p)!.pitch > 0.04 && lag(p)!.pitch > 0.015)
  const copy = new World(JSON.parse(JSON.stringify(day.save())))
  for (let i = 0; i < 160; i++) {
    day.step()
    copy.step()
    assert.deepEqual(p.inertia, copy.body('self').inertia)
    if (i === 83) assert.ok(bank(p)!.pitch < -0.03 && lag(p)!.pitch < -0.01)
  }
  day.advance(300)
  day.enqueue(p.id, { action: 'turn', yaw: 2.8 })
  day.advance(14)
  assert.equal(bank(p), undefined)
  assert.ok(lag(p)!.twist < -0.09)
  day.advance(42)
  assert.equal(p.spin, 0)
  assert.ok(lag(p)!.twist > 0.005)
  const checkpoint = day.save()
  for (const bad of [null, [], [0, NaN], [12, 0], [0, 0, 0]]) {
    const data = structuredClone(checkpoint)
    Object.assign(data.state.people[0].inertia!, { twist: bad })
    assert.throws(() => new World(data), /inertia/)
  }
  assert.throws(() => new World({ ...room, pivots: false }), /inertia/)
})

test('the pressure surface follows a walking head across starts, brakes and turns in either direction', async () => {
  const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
  let worst = 0,
    earlier = 0
  for (const sign of [-1, 1])
    for (const z of [2.3, 3.2, 5.3]) {
      const w = new World(room),
        p = w.body('self')
      w.enqueue(
        p.id,
        z === 3.2
          ? { action: 'walk', to: { x: 0, z } }
          : { action: 'walk', trail: [{ x: 0, z: 2.2 }], to: { x: 2 * sign, z } },
      )
      for (let t = 0; t < 440; t++) {
        w.step()
        poseBody(rig, w.state, p)
        const head = rig.socket('Head', v(0, 0.067, -0.016), new Quaternion())
        worst = Math.max(worst, head.distanceTo(skin(p, t + 1)[0].at))
        const old = { ...p, inertia: undefined }
        poseBody(rig, w.state, old)
        const reference = rig.socket('Head', v(0, 0.067, -0.016), new Quaternion())
        earlier = Math.max(earlier, reference.distanceTo(skin(old, t + 1)[0].at))
      }
    }
  assert.ok(worst < 0.008 && worst < earlier * 0.24, JSON.stringify({ worst, earlier }))
})
