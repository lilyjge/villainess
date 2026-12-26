import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Quaternion } from 'three'
import { headEnd, inclination, type HeadRequest } from '../src/world/head.ts'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody, lookFromEyes } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { court, cast } from '../src/day/room.ts'
import { Rounds } from '../src/day/rounds.ts'
import { sampleScene, readModel } from '../scripts/model.mjs'

const { scene } = await sampleScene(await readModel('public/models/consort-day.glb'))
const nod: HeadRequest = { axis: 'pitch', degrees: 12, cycles: 2 }
const setup = () => court(cast.slice(0, 2), true, true, true).setup

test('head cue recovers continuously, allows no overlap, and cannot displace a walk or utterance', () => {
  const w = new World({ ...setup(), pacedSpeech: true })
  const [p, q] = w.state.people
  w.enqueue(p.id, { action: 'walk', to: { x: 0.2, z: -3 } })
  w.step()
  assert.ok(w.say(p.id, { volume: 'normal', text: 'Good morning.' }))
  assert(w.gesture(p.id, nod))
  assert(w.gesture(q.id, { ...nod, axis: 'yaw' }))
  w.advance(17)
  assert.equal(p.active?.command.action, 'walk')
  assert.ok(p.utterance)
  assert(!w.gesture(p.id, nod))
  assert.equal(w.events.filter((e) => e.kind === 'gesture').length, 2)
  assert.equal(q.head?.axis, 'yaw')
  const copy = JSON.parse(JSON.stringify(w.save()))
  const clone = new World(copy)
  const end = headEnd(q.head!)
  w.advance(end - w.state.tick)
  clone.advance(end - clone.state.tick)
  assert.deepEqual(w.save(), clone.save())
  assert(!p.head && !q.head)
  assert(w.gesture(p.id, nod))
})

test('range and replay validation guard the neck, including near the end of a look', () => {
  const w = new World(setup()),
    p = w.state.people[0]
  for (const patch of [
    { degrees: 0 },
    { degrees: NaN },
    { degrees: -18.3 },
    { cycles: 1.2 },
    { cycles: 4 },
    { axis: 'yes' as 'yaw' },
  ]) {
    assert(!w.gesture(p.id, { ...nod, ...patch }))
  }
  assert(w.gesture(p.id, nod))
  const move = p.head!
  assert.equal(inclination(move, headEnd(move), 0, 0).pitch, 0)
  const peak = headEnd(move) / 4
  assert.ok(inclination(move, peak, 0, 0).pitch > 0.2)
  assert.ok(inclination(move, peak, 1.1, 0).pitch < 0.04)
  const save = w.save()
  save.state.people[0].head!.start = 1
  assert.throws(() => new World(save), /head movement/)
})

test('actual eye socket partly stabilizes intended head movement while keeping changes of aim', () => {
  const w = new World(setup()),
    p = w.state.people[0]
  const rig = new Rig(scene)
  const pose = () => {
    const camera = new PerspectiveCamera()
    const { lower, head } = poseBody(rig, w.state, p)
    lookFromEyes(camera, rig, p, lower, head)
    const q = new Quaternion()
    rig.socket('Head', v(), q)
    return { q, camera, grip: rig.world('Grip_R', v()) }
  }
  p.gaze = { pitch: 0.19, yaw: -0.36 }
  for (const axis of ['pitch', 'yaw', 'roll'] as const) {
    let max = 0
    assert(w.gesture(p.id, { ...nod, axis }))
    const saved = p.head!,
      end = headEnd(saved)
    while (w.state.tick < end) {
      const moving = pose()
      delete p.head
      const still = pose()
      p.head = saved
      const angle = moving.q.angleTo(still.q)
      if (angle > 0.02) {
        const ratio = moving.camera.quaternion.angleTo(still.camera.quaternion) / angle
        assert.ok(Math.abs(ratio - (axis === 'roll' ? 0.82 : 0.16)) < 0.0001)
      }
      max = Math.max(max, angle)
      assert(moving.grip.distanceTo(still.grip) < 1e-6)
      assert(moving.camera.position.distanceTo(still.camera.position) < 0.04)
      w.step()
    }
    assert(Math.abs(max - (12 * Math.PI) / 180) < 0.003)
  }
  const q = pose().camera.quaternion
  p.gaze.yaw += 0.69
  assert(Math.abs(q.angleTo(pose().camera.quaternion) - 0.69) < 0.001)
})

test('preview responds briefly to heard words during a walk, never a sound without words', () => {
  const sample = (words?: string) => {
    const run = new Rounds(cast.slice(0, 1))
    const id = run.world.state.people[0].id
    run.minds[0].listen({
      sense: 'hearing',
      sound: 'voice',
      tick: 0,
      bearing: 'ahead',
      strength: 'clear',
      words,
    })
    for (let i = 0; i < 65; i++) run.step()
    return run.world.events.filter((e) => e.actor === id && e.kind === 'gesture')
  }
  assert.deepEqual(sample(), [])
  assert.equal(sample('Good morning.').length, 1)
})
