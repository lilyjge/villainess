// Verify real sole, cuff and grip positions through collisions and withdrawal.
import assert from 'node:assert/strict'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { strokeScene } from './stroke-scene.ts'
import { toe } from '../src/world/stroke.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const low = []
for (const mesh of rig.pieces) {
  const pos = mesh.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0.15) continue
    low.push({ mesh, i, shoe: mesh.name === 'SilkFloss', side: pos.getX(i) > 0 ? 'left' : 'right' })
  }
}
const stats = {
  poses: 0,
  contacts: 0,
  drop: 0,
  hem: 1,
  sole: 1,
  gap: 1,
  arm: 0,
  foot: 0,
  support: 0,
  handStep: 0,
  footStep: 0,
  nearest: 0,
}
const vertex = v()
for (const limb of ['hand', 'foot', 'release'])
  for (const side of ['left', 'right'])
    for (const power of [0, 0.45, 1]) {
      const { setup, command } = strokeScene(limb, power, side)
      setup.gatherSleeves = setup.balanced = true
      const w = new World(setup),
        p = w.body('reader')
      const suffix = side === 'left' ? '_L' : '_R'
      let base, lastAnkle, lastGrip
      assert(w.enqueue('reader', command))
      for (let time = 0; time < 106; time++) {
        if (time) w.step()
        poseBody(rig, w.state, p)
        rig.group.updateMatrixWorld(true)
        stats.poses++
        const grip = rig.world('Grip' + suffix, v())
        const planted = rig.world('Foot' + (side === 'left' ? '_R' : '_L'), v())
        const ankle = rig.world('Foot' + suffix, v())
        base ??= planted
        stats.support = Math.max(stats.support, base.distanceTo(planted))
        if (lastGrip) stats.handStep = Math.max(stats.handStep, lastGrip.distanceTo(grip))
        if (lastAnkle) stats.footStep = Math.max(stats.footStep, lastAnkle.distanceTo(ankle))
        lastAnkle = ankle
        const hit = w.events.find((e) => e.tick === time && e.kind === 'impact' && e.actor)
        const drop = w.events.find((e) => e.tick === time && e.kind === 'transfer')
        if (drop) {
          const b = drop.to.at
          stats.drop = Math.max(
            stats.drop,
            lastGrip.distanceTo(v(b.x, b.y + setup.items[0].height, b.z)),
          )
        }
        lastGrip = grip
        if (hit) {
          stats.contacts++
          const at = p.active.stroke.at
          if (limb === 'foot') {
            const origin = v(at.x, at.y - toe.height + 0.081, at.z - toe.ahead - 0.023)
            stats.foot = Math.max(stats.foot, ankle.distanceTo(origin))
          } else stats.arm = Math.max(stats.arm, grip.distanceTo(at))
        }
        if (limb !== 'foot') continue
        let left = 1,
          right = -1,
          nearest = 1
        for (const { mesh, i, shoe, side: foot } of low) {
          mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld)
          if (shoe) {
            stats.sole = Math.min(stats.sole, vertex.y)
            if (foot === 'left') left = Math.min(left, vertex.x)
            else right = Math.max(right, vertex.x)
            if (hit && foot === side) nearest = Math.min(nearest, vertex.distanceTo(hit.at))
          } else stats.hem = Math.min(stats.hem, vertex.y)
        }
        stats.gap = Math.min(stats.gap, left - right)
        if (hit) stats.nearest = Math.max(stats.nearest, nearest)
      }
    }
console.log(stats)
assert.equal(stats.contacts, 12)
assert(stats.arm < 0.015 && stats.foot < 0.008 && stats.drop < 0.005)
assert(stats.support < 0.001 && stats.nearest < 0.026)
assert(stats.hem > 0 && stats.sole > -0.001 && stats.gap > 0)
assert(stats.footStep < 0.067 && stats.handStep < 0.09)
