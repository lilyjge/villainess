import assert from 'node:assert/strict'
import { readModel, sampleScene } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { paper, stone } from '../src/content/reach.ts'
import { torso } from '../src/world/posture.ts'
import { contactTick, exchangeTicks } from '../src/world/types.ts'
import { World } from '../src/world/world.ts'

const r = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const pt = v()
const peaks = {},
  where = {}

let frames = 0
for (const [h, z, item] of [
  [0.94, 0.42, paper],
  [1.01, 0.45, paper],
  [1.095, 0.43, stone],
  [1.205, 0.49, paper],
  [0.86, 0.53, stone],
  [1.01, 0.6, paper],
  [1.01, 0.65, paper],
  [1.095, 0.59, stone],
  [1.095, 0.7, stone],
  [1.205, 0.68, paper],
])
  for (const sign of [-1, 1]) {
    const hand = sign > 0 ? 'left' : 'right',
      key = sign > 0 ? '_L' : '_R'
    const w = new World({
      people: [{ id: 'a', x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 0.62 } }],
      floor: { left: -3, right: 3, near: 3, far: -3 },
      tables: [{ x: 0, y: 0, z: 0.75, depth: 0.8, width: 0.9, height: h }],
      items: [{ ...item, location: { at: { x: 0, y: h, z } } }],
      cases: [],
      panels: [],
      lowReach: true,
      leanReach: true,
      gatherSleeves: true,
      balanced: true,
      planted: true,
      responsive: true,
    })
    const s = w.state,
      p = w.body('a')
    w.enqueue(
      'a',
      { action: 'reach', hand, at: { x: 0, y: h + item.height, z } },
      { action: 'place', hand, at: { x: 0.08 * sign, y: h, z } },
    )
    poseBody(r, s, p)
    r.group.updateMatrixWorld(true)
    const feet = ['Foot_L', 'Foot_R'].map((n) => [n, r.world(n, v())])
    const last = ['Forearm_L', 'Forearm_R', 'Grip_L', 'Grip_R', 'Head'].map((n) => [
      n,
      r.world(n, v()),
    ])
    for (let tick = 1; tick <= 2 * exchangeTicks; tick++) {
      w.step()
      poseBody(r, s, p)
      r.group.updateMatrixWorld(true)
      frames++
      const check = (name, value, notes = '') => {
        if ((peaks[name] ?? -Infinity) < value) {
          peaks[name] = value
          where[name] = [h, z, sign, tick, notes]
        }
      }
      for (const [n, a] of feet) check('slip', a.distanceTo(r.world(n, pt)))
      for (const [n, a] of last) {
        check(n.split('_')[0] + 'Speed', a.distanceTo(r.world(n, pt)), n)
        a.copy(pt)
      }
      if (tick === contactTick || tick === contactTick + exchangeTicks) {
        const at = v(tick === contactTick ? 0 : 0.08 * sign, h + item.height, z)
        check('error', r.world('Grip' + key, pt).distanceTo(at))
      }
      const head = torso(p, 1.52),
        shoulder = torso(p, 1.37)
      shoulder.x += 0.123 * sign
      check('head', r.world('Head', pt).distanceTo(head))
      check('shoulder', r.world('UpperArm' + key, pt).distanceTo(shoulder))
      for (const m of r.pieces) {
        const pos = m.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          if (pos.getY(i) > 1.43) continue
          m.getVertexPosition(i, pt)
          if (-pt.y > (peaks.floor ?? -1)) check('floor', -pt.y, m.name)
          if (Math.abs(pt.x) < 0.45 && pt.z > 0.35 && pt.y < h && pt.z < 1.15) {
            const d = Math.min(pt.z - 0.35, h - pt.y, 0.45 - Math.abs(pt.x))
            if (d > (peaks.table ?? 0)) check('table', d, [m.name, i, pt.toArray()])
          }
        }
      }
    }
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, 2)
  }
console.log({ frames, peaks, where })
assert.ok(peaks.slip < 0.001 && peaks.error < 0.002)
assert.ok(peaks.floor < 0.001 && (peaks.table ?? 0) < 0.001)
assert.ok(peaks.shoulder < 0.014 && peaks.head < 0.025)
assert.ok(peaks.ForearmSpeed < 0.04 && peaks.GripSpeed < 0.035 && peaks.HeadSpeed < 0.012)
