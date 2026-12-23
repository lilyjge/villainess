import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Actor } from '../src/study/actor.ts'
import { Rehearsal } from '../src/study/rehearsal.ts'
import { atStand, hook, walkable } from '../src/study/plan.ts'
import { Rig, v } from '../src/motion/rig.ts'
import { animate } from '../src/motion/animate.ts'
import { sampleScene, readModel } from '../scripts/model.mjs'

const { scene } = await sampleScene(await readModel())
const dt = 1 / 60

test('a full saved rehearsal stays walkable and finishes with the same possession', () => {
  const a = new Actor(),
    cue = new Rehearsal()
  const snapshots = []
  for (let run = 0; run < 2; run++) {
    cue.start(a)
    assert(!a.carrying)
    let took = 0
    for (let i = 0; i < 1800 && cue.active; i++) {
      const held = a.carrying
      cue.tick(a)
      a.tick(dt)
      assert(walkable(a))
      if (a.carrying !== held) took++
    }
    assert(!cue.active)
    assert(a.carrying)
    assert.equal(took, 1)
    assert.equal(a.state.phase, 'idle')
    snapshots.push(a.state)
  }
  assert.deepEqual(snapshots[0], snapshots[1])
})

test('interruption releases a bow smoothly and leaves the next request in control', () => {
  const a = new Actor()
  a.command({ action: 'bow' })
  for (let i = 0; i < 83; i++) a.tick(dt)
  const before = a.pose()
  assert(before.bow > 0.96)
  a.command({ action: 'listen' })
  assert.deepEqual(a.pose(), before)
  for (let i = 0; i < 17; i++) a.tick(dt)
  assert.equal(a.pose().bow, 0)
  assert(a.pose().eyes > 0)
})

test('world-space animated grip contacts the hook, lifts free, and places it back', () => {
  const r = new Rig(scene)
  const a = new Actor()
  const joint = r.group.getObjectByName('Grip_R')!
  for (const action of ['take', 'return'] as const) {
    a.command({ action })
    let lift = 0,
      changes = 0
    for (let i = 0; i < 350; i++) {
      const previous = a.carrying
      a.tick(dt)
      const grip = animate(r, a)
      const actual = joint.getWorldPosition(v())
      assert(grip.distanceTo(actual) < 0.0001)
      if (a.cue === action && a.carrying) lift = Math.max(lift, actual.y - hook.y)
      if (a.carrying !== previous) {
        assert(Math.abs(a.x - atStand.x) < 0.0001)
        assert(actual.distanceTo(hook) < 0.001)
        changes++
      }
    }
    assert(lift > 0.03, 'Loop must clear peg')
    assert.equal(changes, 1)
  }
})

test('the supporting slipper remains planted during a steady stride', () => {
  const r = new Rig(scene),
    a = new Actor()
  Object.assign(a, { yaw: 0, targetYaw: 0, motion: 1, composure: 0, x: 0, z: -3 })
  a.command({ action: 'walk', x: 0, z: 4 })
  const ankle = r.group.getObjectByName('Foot_L')!
  animate(r, a)
  const anchor = ankle.getWorldPosition(v())
  for (let tick = 0; tick < 23; tick++) {
    a.tick(dt)
    animate(r, a)
    const actual = ankle.getWorldPosition(v())
    assert(anchor.distanceTo(actual) < 0.001, 'Left foot slid ' + anchor.distanceTo(actual) + ' m')
  }
})

test('the actual skinned lining stays above the court during travel, turn, bow and reach', () => {
  const a = new Actor(),
    r = new Rig(scene)
  const cloth = r.pieces.find((x) => x.name === 'MoonSilk')!
  const pos = cloth.geometry.getAttribute('position')
  const hem = []
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.16) hem.push(i)
  assert(hem.length > 80)
  const point = v()
  let low = Infinity
  for (const action of ['bow', 'take', 'bow', 'return', 'stroll'] as const) {
    assert(a.command({ action }))
    for (let i = 0; i < (action === 'stroll' ? 1180 : 355); i++) {
      a.tick(dt)
      animate(r, a)
      r.group.updateMatrixWorld(true)
      cloth.skeleton.update()
      for (const index of hem) low = Math.min(low, cloth.getVertexPosition(index, point).y)
    }
  }
  assert(low > 0.002, 'Hem height ' + low + ' m')
})

test('performers share mesh buffers while joints and combined blinks stay independent', () => {
  const one = new Rig(scene),
    two = new Rig(scene, false)
  assert.equal(one.pieces.length, 9)
  assert.equal(one.pieces[0].skeleton.bones.length, 51)
  assert.equal(new Set(one.pieces.map((m) => m.skeleton)).size, 1)
  assert.notEqual(one.pieces[0].skeleton, two.pieces[0].skeleton)
  one.expression('LookRight', 0.8)
  one.expression('Blink', 1)
  let blinkCount = 0
  for (const [i, m] of one.pieces.entries()) {
    assert.equal(m.geometry, two.pieces[i].geometry)
    assert.equal(m.material, two.pieces[i].material)
    const id = m.morphTargetDictionary?.Blink
    if (id !== undefined) {
      blinkCount++
      assert.equal(m.morphTargetInfluences![id], 1)
      assert.equal(two.pieces[i].morphTargetInfluences![id], 0)
    }
  }
  assert.equal(blinkCount, 2)
})
