// Check actual deformed fingertip vertices against a narrow, vertical load.
// Grip markers alone cannot detect a finger passing through the shaft.
import assert from 'node:assert/strict'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { desktop, paper } from '../src/content/reach.ts'
import { contactTick } from '../src/world/types.ts'

const scene = (await sampleScene(await readModel('public/models/consort-day.glb'))).scene
const rig = new Rig(scene),
  reference = new Rig(scene)
const tests = ['Thumb', 'Index', 'Middle']
const tips = new Map()
for (const m of rig.pieces) {
  const g = m.geometry.attributes
  for (let i = 0; i < g.position.count; i++) {
    const part = m.skeleton.bones[g.skinIndex.getX(i)].name
    if (!/^(Thumb|Index|Middle)Tip_[LR]$/.test(part)) continue
    if (!tips.has(part)) tips.set(part, [])
    tips.get(part).push([m, i])
  }
}
assert.equal(tips.size, 6)
let poses = 0,
  maximum = 0,
  maxGrip = 0,
  positions = 0
for (const hand of ['left', 'right']) {
  const suffix = hand === 'left' ? '_L' : '_R'
  const sign = hand === 'left' ? 1 : -1
  for (const diameter of [0.01, 0.012, 0.014, 0.016, 0.018, 0.02]) {
    const layout = desktop(paper)
    layout.items[0].marks = []
    layout.balanced = true
    // The same grip also carries a plain cylinder with no writing action.
    layout.items.push({
      id: 'load',
      label: 'dowel',
      shape: 'cylinder',
      width: diameter,
      height: 0.136,
      depth: diameter,
      grip: diameter,
      kg: 0.024,
      color: 2,
      location: { owner: 'reader', hand },
      anchor: { x: 0, y: 0.067, z: 0 },
      pigment: { color: 1, units: 2 },
    })
    layout.people[0].x = sign * 0.123
    const w = new World(layout)
    const p = w.body('reader')
    w.enqueue('reader', {
      action: 'write',
      text: 'AB',
      size: 0.032,
      hand,
      at: { x: 0, y: 1.065, z: 0 },
    })
    for (let t = 0; t <= 222; t++) {
      poseBody(rig, w.state, p)
      rig.group.updateMatrixWorld(true)
      const center = rig.world('Grip' + suffix, v())
      if (t >= contactTick && t <= contactTick + 92) {
        const goal = p.active.contactAt
        maxGrip = Math.max(maxGrip, center.distanceTo(v(goal.x, goal.y, goal.z)))
        positions++
      }
      for (const name of tests) {
        let gap = Infinity
        for (const [m, i] of tips.get(name + 'Tip' + suffix)) {
          const offset = m.getVertexPosition(i, v()).applyMatrix4(m.matrixWorld).sub(center)
          if (Math.abs(offset.y) <= 0.054)
            gap = Math.min(gap, Math.hypot(offset.x, offset.z) - diameter / 2)
        }
        maximum = Math.max(maximum, Math.abs(gap))
      }
      poses++
      w.step()
    }
    assert.equal(w.state.items[0].marks.length, 2)
    w.enqueue('reader', { action: 'place', hand, at: { x: sign * 0.178, y: 1.06, z: 0 } })
    w.advance(146)
    assert.equal(p.last, 'release')
    for (const r of [rig, reference]) {
      poseBody(r, w.state, p)
      r.group.updateMatrixWorld(true)
    }
    for (let i = 0; i < rig.pieces.length; i++) {
      const a = rig.pieces[i],
        b = reference.pieces[i]
      assert.deepEqual(a.morphTargetInfluences, b.morphTargetInfluences)
      for (const [j, bone] of a.skeleton.bones.entries())
        if (bone.name.endsWith(suffix))
          assert.deepEqual(bone.matrixWorld, b.skeleton.bones[j].matrixWorld)
    }
  }
}
console.log({ poses, positions, padErrorMM: maximum * 1000, gripErrorMM: maxGrip * 1000 })
assert.ok(maximum < 0.0003)
assert.ok(maxGrip < 0.001)
