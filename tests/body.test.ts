import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { storage, gallery, outerCourt } from '../src/content/storage.ts'
import { Rig, v } from '../src/motion/rig.ts'
import { lookFromEyes, poseBody, itemBase } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { contactTick, releaseTicks } from '../src/world/types.ts'
import { sampleScene, readModel } from '../scripts/model.mjs'

const { scene } = await sampleScene(await readModel())

test('the imported GLB grips, transports and releases either load without a jump on contact or seek', () => {
  for (const data of [gallery, outerCourt]) {
    const { setup, putAway } = storage(data)
    const w = new World(setup)
    const p = w.body('first'),
      rig = new Rig(scene)
    const rigs = new Map([[p.id, rig]])
    const base = () => itemBase(w.state.items[0], rigs)
    const joint = (name: string) => rig.group.getObjectByName(name)!.getWorldPosition(v())
    let contacts = 0
    w.enqueue(p.id, ...putAway)
    for (let tick = 0; tick < 930; tick++) {
      const before = base(),
        other = joint('Grip_L')
      const start = w.events.length
      w.step()
      poseBody(rig, w.state, p)
      if (w.events.slice(start).some((e) => e.kind === 'transfer')) {
        contacts++
        assert(joint('Grip_L').distanceTo(other) < 0.002, 'free hand moved at contact')
        assert(base().distanceTo(before) < 0.001)
        const { x, y, z } = w.state.items[0].anchor!
        assert(joint('Grip_R').distanceTo(base().add(v(x, y, z))) < 0.001)
        const snapshot = w.save()
        const grip = joint('Grip_R')
        poseBody(rig, snapshot.state, snapshot.state.people[0])
        assert(joint('Grip_R').distanceTo(grip) < 0.0001)
        assert.deepEqual(w.save(), snapshot)
      }
    }
    assert.equal(contacts, 2)
  }
})

test('a canceled reach withdraws from its actual pose with or without a load', () => {
  for (const when of [contactTick - 1, contactTick + 1]) {
    const { setup, putAway } = storage(gallery)
    const w = new World(setup),
      p = w.body('first'),
      rig = new Rig(scene)
    const grip = () => {
      poseBody(rig, w.state, p)
      return rig.world('Grip_R', v())
    }
    w.enqueue(p.id, putAway[0])
    w.advance(when)
    const contact = grip()
    w.cancel(p.id)
    assert(grip().distanceTo(contact) < 0.001)
    w.advance(releaseTicks)
    assert(grip().distanceTo(contact) > 0.1)
    assert.equal('owner' in w.state.items[0].location, when > contactTick)
  }
})

test('pointing uses the chosen arm, and the eye camera follows yaw and the bowed head', () => {
  const w = new World(storage(gallery).setup),
    p = w.body('second'),
    rig = new Rig(scene)
  const camera = new PerspectiveCamera()
  function pose() {
    const { lower } = poseBody(rig, w.state, p)
    lookFromEyes(camera, rig, p, lower)
    return camera.getWorldDirection(v())
  }
  assert(pose().distanceTo(v(0, 0, -1)) < 0.001)
  assert(Math.abs(camera.position.y - 1.596) < 0.01)
  for (const hand of ['left', 'right'] as const) {
    w.enqueue(p.id, { action: 'point', hand, ticks: 60 })
    w.advance(30)
    pose()
    const sign = hand === 'left' ? 1 : -1
    const finger = rig.group
      .getObjectByName('IndexTip' + (hand === 'left' ? '_L' : '_R'))!
      .getWorldPosition(v())
    assert((finger.x - p.x) * sign < -0.6)
    w.advance(30)
  }
  w.enqueue(
    p.id,
    { action: 'look', gaze: { yaw: 0.4, pitch: 0.1 } },
    { action: 'bow', lowerEyes: true },
  )
  w.advance(8)
  const forward = pose()
  assert(forward.x < -0.34 && forward.y < -0.08)
  w.advance(60)
  assert(pose().y < -0.6)
  assert(camera.position.y < 1.54)
})

test('a hand stays on the moving cover through the last hinge tick, then withdraws', () => {
  const { setup, putAway } = storage(gallery)
  const w = new World(setup),
    p = w.body('first'),
    rig = new Rig(scene)
  const measured: number[] = []
  let previous = v()
  w.enqueue(p.id, ...putAway)
  for (let i = 0; i < 1200; i++) {
    w.step()
    const a = p.active
    if (!a || !['open', 'close'].includes(a.command.action)) continue
    poseBody(rig, w.state, p)
    const hand = rig.world('Grip_L', v())
    const age = w.state.tick - a.start
    if (a.contactAt && age <= contactTick + 36) {
      const { x, y, z } = a.contactAt
      measured.push(hand.distanceTo(v(x, y, z)))
      assert(hand.distanceTo(previous) < 0.015)
    }
    previous = hand
  }
  assert.equal(measured.length, 74)
  const miss = Math.max(...measured)
  assert(miss < 0.002, 'grip error ' + miss)
})
