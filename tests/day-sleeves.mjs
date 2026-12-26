// Check the whole moving arm, including misses and the return from contact.
import assert from 'node:assert/strict'
import { readModel, sampleScene } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { paper, stone } from '../src/content/reach.ts'
import { contactTick, exchangeTicks } from '../src/world/types.ts'
import { World } from '../src/world/world.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)

function samples(suffix) {
  const parts = []
  let tip
  for (const mesh of rig.pieces) {
    const { position, skinWeight, skinIndex } = mesh.geometry.attributes
    const joints = mesh.skeleton.bones.map((b) => b.name)
    const indices = []
    for (let i = 0; i < position.count; i++) {
      let moving = false
      for (let j = 0; j < 4; j++) {
        if (!skinWeight.getComponent(i, j)) continue
        const name = joints[skinIndex.getComponent(i, j)]
        if (
          !name.endsWith(suffix) ||
          !/^(UpperArm|Forearm|Cuff|Hand|Index|Middle|Ring|Little|Thumb)/.test(name)
        )
          continue
        moving = true
        const y = position.getY(i)
        if (name === 'Cuff' + suffix && (!tip || y < tip.y)) tip = { mesh, i, y }
      }
      if (moving) indices.push(i)
    }
    if (indices.length) parts.push({ mesh, indices })
  }
  assert.ok(tip && parts.some(({ mesh }) => mesh.name === 'Hands'))
  return { parts, tip }
}

function targets(hand) {
  const cases = []
  if (hand === 'right') {
    for (const z of [0.37, 0.43, 0.48, 0.53, 0.59, 0.65])
      for (const h of [0.875, 0.975, 1.05, 1.18, 1.25])
        for (const x of [-0.205, 0.135, 0.34]) cases.push({ x, z, h, item: paper })
  } else {
    let seed = 5118
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < (process.argv.includes('--full') ? 180 : 30); i++)
      cases.push({
        h: 0.86 + 0.39 * random(),
        z: 0.37 + 0.31 * random(),
        item: i % 2 ? stone : paper,
        x: -0.27 + 0.65 * random(),
      })
  }
  return cases
}

function measure(hand, gatherSleeves) {
  const suffix = hand === 'left' ? '_L' : '_R'
  const { parts, tip } = samples(suffix)
  const stats = {
    hand,
    gatherSleeves,
    frames: 0,
    transfers: 0,
    misses: 0,
    clipped: 0,
    peak: 0,
    error: 0,
    grip: 0,
    elbow: 0,
    cuff: 0,
    trail: 0,
  }
  const pt = v(),
    prev = v(),
    prevGrip = v(),
    prevElbow = v()
  for (const { x, z, h, item } of targets(hand)) {
    const w = new World({
      people: [{ id: 'a', x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 0.62 } }],
      floor: { left: -3, right: 3, near: 3, far: -3 },
      tables: [{ x: 0, y: 0, z: 0.75, depth: 0.8, width: 0.9, height: h }],
      items: [{ ...item, location: { at: { x, y: h, z } } }],
      cases: [],
      panels: [],
      lowReach: true,
      leanReach: true,
      gatherSleeves,
      balanced: true,
      planted: true,
      responsive: true,
    })
    const target = { x, y: h + item.height, z }
    w.enqueue('a', { action: 'reach', hand, at: target })
    let depth = 0
    for (let tick = 0; tick <= exchangeTicks; tick++) {
      if (tick) w.step()
      poseBody(rig, w.state, w.body('a'))
      rig.group.updateMatrixWorld(true)
      const elbow = rig.at('Forearm' + suffix),
        grip = rig.at('Grip' + suffix)
      tip.mesh.getVertexPosition(tip.i, pt)
      if (tick) {
        stats.frames++
        stats.cuff = Math.max(stats.cuff, pt.distanceTo(prev))
        stats.grip = Math.max(stats.grip, grip.distanceTo(prevGrip))
        stats.elbow = Math.max(stats.elbow, elbow.distanceTo(prevElbow))
        stats.trail = Math.max(stats.trail, Math.min(rig.at('Hand' + suffix).z, elbow.z) - pt.z)
      }
      prev.copy(pt)
      prevGrip.copy(grip)
      prevElbow.copy(elbow)
      if (tick === contactTick && w.events.some((e) => e.kind === 'transfer')) {
        stats.error = Math.max(stats.error, grip.distanceTo(target))
      }
      for (const { mesh, indices } of parts)
        for (const i of indices) {
          mesh.getVertexPosition(i, pt)
          if (pt.z > 0.35 && pt.y < h && pt.z < 1.15 && Math.abs(pt.x) < 0.45)
            depth = Math.max(
              depth,
              Math.min(pt.z - 0.35, 1.15 - pt.z, h - pt.y, 0.45 - Math.abs(pt.x)),
            )
        }
    }
    const transfers = w.events.filter((e) => e.kind === 'transfer')
    if (transfers.length) {
      assert.equal(transfers.length, 1)
      assert.equal(transfers[0].tick, contactTick)
      stats.transfers++
    } else stats.misses++
    stats.peak = Math.max(stats.peak, depth)
    if (depth > 0.001) stats.clipped++
  }
  console.log(stats)
  return stats
}

for (const hand of ['right', 'left']) {
  const after = measure(hand, true)
  assert.ok(after.transfers && after.misses)
  assert.equal(after.clipped, 0)
  assert.ok(after.error < 0.002 && after.grip < 0.035 && after.cuff < 0.04 && after.elbow < 0.045)
  assert.ok(after.trail < 0.29)
  if (process.argv.includes('--compare')) {
    const before = measure(hand, false)
    assert.equal(before.transfers, after.transfers)
    assert.ok(before.trail > after.trail && before.cuff > after.cuff)
  }
}
