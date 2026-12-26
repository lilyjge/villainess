import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eyeLevel } from '../src/core/body.ts'
import { carriedBox } from '../src/world/geometry.ts'
import { strokeScene } from './stroke-scene.ts'
import type { Setup } from '../src/world/types.ts'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'

import { World } from '../src/world/world.ts'
import { skin } from '../src/world/surfaces.ts'
import { Quaternion, PerspectiveCamera } from 'three'
import { poseBody, lookFromEyes, itemBase } from '../src/motion/body.ts'
import tray from './fixtures/carry.json' with { type: 'json' }
import { torso } from '../src/world/posture.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const scales = [0.9, 0.95, 1, 1.05, 1.1],
  features = {
    planted: true,
    momentum: true,
    balanced: true,
    responsive: true,
    eyeHead: true,
    inertia: true,
    pivots: true,
    lowReach: true,
    leanReach: true,
    gatherSleeves: true,
    followHand: true,
    dynamics: true,
    interoception: true,
    carryLoads: true,
    loadDynamics: 'impacts',
    contactRoutes: true,
  } as const
const actor = (bodyScale: number, overrides: Partial<Setup> = {}) =>
  new World({
    floor: { left: -9, right: 9, near: 10, far: -10 },
    tables: [],
    panels: [],
    cases: [],
    items: [],
    people: [{ id: 'A', x: 0, z: 0, yaw: 0, bodyScale }],
    ...features,
    ...overrides,
  })

test('stature has a bounded domain independent of strength and explicit capability limits', () => {
  for (const n of [NaN, Infinity, -1, 0, 0.89, 1.11]) assert.throws(() => actor(n))
  for (const size of scales) {
    const w = actor(size),
      p = w.body('A')
    assert.equal(p.reach, 0.68 * size)
    assert.equal(p.span, 0.085 * size)
    assert.equal(p.lift, 3)
    const s = w.save()
    const t = new World(s)
    assert.deepEqual(t.state, w.state)
  }
  const p = actor(1, {
    people: [{ id: 'A', x: 0, z: 0, yaw: 0, bodyScale: 0.94, reach: 0.55, span: 0.07, lift: 2 }],
  }).body('A')
  assert.deepEqual([p.reach, p.span, p.lift], [0.55, 0.07, 2])
})
test('the same eight-metre journey changes cadence while eyes, pressure and the supporting foot track the skeleton', () => {
  const counts: number[] = []

  for (const bodyScale of scales) {
    const w = actor(bodyScale),
      s = w.state,
      p = s.people[0],
      cam = new PerspectiveCamera()
    const m = poseBody(rig, s, p)
    lookFromEyes(cam, rig, p, m.lower, m.head, m.eyes)
    w.enqueue('A', { action: 'walk', to: { x: 0, z: 8 } })
    let err = 0,
      drift = 0,
      before,
      steps: number[] = []
    for (let i = 0; i < 540; i++) {
      let n = w.events.length
      w.step()
      poseBody(rig, s, p)
      if (i % 79 === 0) assert.deepEqual(new World(w.save()).state, s)
      const h = rig.socket('Head', v(0, 0.067, -0.016), new Quaternion())
      err = Math.max(err, h.distanceTo(skin(p, s.tick)[0].at))
      const feet = ['Foot_L', 'Foot_R'].map((n) => rig.world(n, v()))
      if (before) drift = Math.max(drift, Math.min(...feet.map((a, i) => a.distanceTo(before[i]))))
      if (w.events.slice(n).some((e) => e.sound === 'step')) steps.push(p.z)
      before = feet
    }

    assert.ok(Math.abs(cam.position.y - eyeLevel * bodyScale) < 1e-6)
    assert.ok(err < 0.007)
    assert.ok(drift < 1e-6)
    assert.ok(Math.abs(p.z - 8) < 0.002)
    counts.push(steps.length)
  }
  assert.ok(counts.every((v, i) => i === 0 || v < counts[i - 1]))
})
test('a real support keeps its world height through sitting, seeking and standing', () => {
  for (const size of scales) {
    const bench = { x: 0, z: -0.616, width: 1.65, depth: 0.48, height: 0.45, y: 0 }
    const w = actor(size, { tables: [bench] })
    w.enqueue('A', { action: 'sit', at: { x: 0, y: 0.45, z: -0.616 } })
    while (!w.body('A').support && w.state.tick < 190) w.step()
    w.advance(41)
    assert.equal(w.body('A').support?.descent, 42)
    const twin = new World(w.save())
    w.advance(105)
    twin.advance(105)
    const p = w.body('A')
    assert.equal(p.support?.height, 0.45)
    assert.deepEqual(twin.state, w.state)
    poseBody(rig, w.state, p)
    assert.ok(
      rig.socket('Head', v(0, 0.067, -0.016), new Quaternion()).distanceTo(torso(p, 1.587)) < 0.04,
    )
    w.enqueue('A', { action: 'stand' })
    w.advance(150)
    assert.equal(p.support, undefined)
  }
})
test('the same full-size prop stays on the simulated grip across bodies', () => {
  for (const bodyScale of scales) {
    const w = new World({
        ...tray.room,
        ...features,
        people: [{ ...tray.stations[0], bodyScale }],
      }),
      p = w.state.people[0]
    const rigs = new Map([[p.id, rig]])
    w.enqueue(p.id, { action: 'reach', hand: 'right', at: { x: 0, y: 1.05, z: 0.155 } })
    let samples = 0
    for (let i = 0; i < 240; i++) {
      w.step()
      poseBody(rig, w.state, p)
      const item = w.state.items[0],
        at = carriedBox(w.state, item)
      if (at) {
        samples++
        assert.equal(at.width, tray.room.items[0].width)
        assert.ok(itemBase(item, rigs).distanceTo(at) < 1e-6)
      }
    }
    assert.ok(samples > 150)
  }
})
test('a hand and a foot can each dislodge the same stone at every tested size', () => {
  for (const bodyScale of scales)
    for (const action of ['hand', 'foot'] as const) {
      const { setup, command } = strokeScene(action)
      setup.people[0] = { ...setup.people[0], bodyScale }
      const w = new World({ ...setup, ...features })
      w.enqueue('reader', command)
      w.advance(150)
      const end = w.state.items[0].location
      assert.ok('at' in end && end.at.z > 0.43)
    }
})
