// A physical grip and the imported mesh must agree before, during and
// after a change of hands. Check the fingers and the loose cuff as well.
import assert from 'node:assert/strict'
import { readModel, sampleScene } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { World } from '../src/world/world.ts'
import { opposite } from '../src/world/change.ts'
import { carriedBox, shaft } from '../src/world/geometry.ts'
import { poseBody, itemBase } from '../src/motion/body.ts'
import { contactTick, exchangeTicks } from '../src/world/types.ts'
import { stone, paper } from '../src/content/reach.ts'
import { gallery } from '../src/content/storage.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const rigs = new Map([['p', rig]])
const cuffs = [],
  tips = new Map()
for (const m of rig.pieces) {
  const a = m.geometry.attributes
  for (let i = 0; i < a.position.count; i++) {
    const part = m.skeleton.bones[a.skinIndex.getX(i)].name
    if (/^(Cuff|Forearm)_[LR]$/.test(part)) {
      cuffs.push({ m, i, left: part.endsWith('_L'), prior: v() })
    }
    if (/^(Thumb|Index|Middle)Tip_[LR]$/.test(part)) {
      if (!tips.has(part)) tips.set(part, [])
      tips.get(part).push([m, i])
    }
  }
}
assert.ok(cuffs.length > 1000)
assert.equal(tips.size, 6)
const items = [
  paper,
  stone,
  gallery.object,
  ...[0.01, 0.014, 0.02].map((width) => ({
    ...stone,
    shape: 'cylinder',
    width,
    depth: width,
    height: 0.23,
    anchor: { x: 0, y: 0.132, z: 0 },
    grip: width,
  })),
  { ...stone, width: 0.27, depth: 0.19, height: 0.025, kg: 0.48, bearingKg: 1 },
]
const peaks = {},
  where = {}
const pt = v()
let poses = 0,
  contacts = 0
for (const item of items)
  for (const hand of ['right', 'left'])
    for (const yaw of [0, Math.PI / 2, Math.PI * 0.33]) {
      const stack = !!item.bearingKg
      if (stack && yaw) continue
      const sign = hand === 'left' ? 1 : -1
      const source = { ...item, location: { owner: 'p', hand } }
      const all = [source]
      if (stack) {
        source.anchor = { x: 0.09 * sign, y: item.height, z: 0.061 }
        all.push({
          ...stone,
          id: 'child',
          location: { owner: 'p', hand, loadOffset: { x: 0, y: item.height, z: 0 } },
        })
      }
      const w = new World({
        floor: { left: -3, right: 3, far: -3, near: 3 },
        tables: [],
        cases: [],
        panels: [],
        people: [
          {
            id: 'p',
            x: 0,
            z: 0,
            yaw,
            ...(stack ? { steady: { [hand]: { x: 0.225 * sign, y: 1.22, z: 0.32 } } } : {}),
          },
        ],
        items: all,
        carryLoads: true,
        interoception: true,
        balanced: true,
        planted: true,
        followHand: true,
        eyeHead: true,
      })
      const p = w.body('p'),
        s = w.state,
        root = s.items[0]
      w.enqueue('p', { action: 'switch', hand }, { action: 'switch', hand: opposite(hand) })
      const prior = []
      for (let t = 0; t <= 2 * exchangeTicks; t++) {
        if (t) w.step()
        poseBody(rig, s, p)
        rig.group.updateMatrixWorld(true)
        poses++
        const check = (k, val) => {
          if (val > (peaks[k] ?? -Infinity)) {
            peaks[k] = val
            where[k] = [item.width, hand, +yaw.toFixed(2), t]
          }
        }
        const at = itemBase(root, rigs),
          model = carriedBox(s, root)
        if (model) check('error', at.distanceTo(model))
        const points = [
          at,
          rig.world('Grip_R', v()),
          rig.world('Grip_L', v()),
          rig.world('Forearm_R', v()),
          rig.world('Forearm_L', v()),
        ]
        points.forEach((q, i) => {
          if (t) check(i === 0 ? 'load' : i <= 2 ? 'grip' : 'elbow', q.distanceTo(prior[i]))
          prior[i] = q
        })
        let left = Infinity,
          right = -Infinity,
          move = 0
        for (const sample of cuffs) {
          sample.m.getVertexPosition(sample.i, pt)
          if (sample.left) left = Math.min(left, pt.x)
          else right = Math.max(right, pt.x)
          if (t) move = Math.max(move, sample.prior.distanceTo(pt))
          sample.prior.copy(pt)
        }
        check('cuff', move)
        check('overlap', right - left)
        if (t % exchangeTicks === contactTick) {
          contacts++
          new World(w.save())
          const planned = p.active.change
          for (const [side, key] of [
            ['left', '_L'],
            ['right', '_R'],
          ]) {
            const center = rig.world('Grip' + key, v())
            check('error', center.distanceTo(planned[side]))
            const diameter = shaft(root)
            if (!diameter) continue
            for (const part of ['Thumb', 'Index', 'Middle']) {
              let gap = Infinity
              for (const [m, i] of tips.get(part + 'Tip' + key)) {
                m.getVertexPosition(i, pt).applyMatrix4(m.matrixWorld).sub(center)
                if (Math.abs(pt.y) <= 0.054)
                  gap = Math.min(gap, Math.hypot(pt.x, pt.z) - diameter / 2)
              }
              check('fingers', Math.abs(gap))
            }
          }
        }
      }
      assert.equal(w.events.filter((e) => e.kind === 'transfer' && !e.via).length, 2)
    }
console.log({ poses, contacts, peaks, where })
assert.ok(peaks.error < 0.001 && peaks.fingers < 0.001)
assert.ok(peaks.overlap < 0)
assert.ok(peaks.grip < 0.025 && peaks.load < 0.018 && peaks.elbow < 0.024 && peaks.cuff < 0.04)
