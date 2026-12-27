import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion } from 'three'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { protection, recoil } from '../src/world/brace.ts'
import { skin } from '../src/world/surfaces.ts'

function standing(yaw = 0) {
  return new World({
    avoidance: true,
    responsive: true,
    eyeHead: true,
    planted: true,
    interoception: true,
    floor: { left: -10, right: 10, far: -10, near: 10 },
    people: [{ id: 'one', x: 0.35, z: 0.7, yaw }],
    cases: [],
    tables: [],
    items: [],
    panels: [],
  })
}

test('a protective movement has latency, cannot stack and recovers without translating the feet', () => {
  const w = standing(),
    p = w.body('one'),
    feet = structuredClone(p.feet)
  assert(recoil(p, 1, { x: 1, y: 1.7, z: 2.34 }))
  assert.equal(p.brace?.side, 1)
  for (let n = 0; n < 66; n++) {
    assert.equal(recoil(p, 0.8), false)
    const angle = protection(p)
    if (n <= 7 || n >= 48) assert.equal(angle, undefined)
    if (n === 11) assert.equal(angle?.blink, 1)
    const save = w.save()
    const copy = new World(save)
    w.step()
    copy.step()
    assert.deepEqual(w.state, copy.state)
    assert.deepEqual(p.feet, feet)
  }
  assert.equal(p.brace, undefined)
  assert(recoil(p, 0.9))
  assert.equal(p.brace?.side, 0)
})

test('corrupt protective movements are rejected when restoring a checkpoint', () => {
  const w = standing()
  recoil(w.body('one'), 0.86)
  for (const extra of [
    { age: -8 },
    { age: 59 },
    { age: 2.1 },
    { side: 2 },
    { effort: 1.1 },
    { effort: NaN },
    { lean: 0 },
  ]) {
    const save = w.save()
    Object.assign(save.state.people[0].brace!, extra)
    assert.throws(() => new World(save), /protective/)
  }
})

test('the moving head collider stays close to the animated skull while dodging either way', async () => {
  const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
  let worst = 0,
    peak = 0
  for (const yaw of [0, -1.7, 0.88, Math.PI])
    for (const side of [1, -1]) {
      const w = standing(yaw),
        p = w.body('one')
      recoil(p, 1, { x: p.x + side * Math.cos(yaw), y: 1.49, z: p.z - side * Math.sin(yaw) })
      for (let n = 0; n < 65; n++) {
        w.step()
        poseBody(rig, w.state, p)
        const head = rig.socket('Head', v(0, 0.067, -0.016), new Quaternion())
        const at = skin(p, w.state.tick)[0].at
        worst = Math.max(worst, head.distanceTo(at))
        peak = Math.max(peak, Math.hypot(head.x - p.x, head.z - p.z))
      }
    }
  assert(worst < 0.012, 'head mismatch ' + worst)
  assert(peak > 0.12 && peak < 0.2, 'shift ' + peak)
})
