import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleScene, readModel } from '../scripts/model.mjs'
import { Rig, v } from '../src/motion/rig.ts'
import { poseBody } from '../src/motion/body.ts'
import { World } from '../src/world/world.ts'
import { desktop, stone } from '../src/content/reach.ts'
import { contactTick } from '../src/world/types.ts'

const rig = new Rig((await sampleScene(await readModel('public/models/consort-day.glb'))).scene)
const floor = {
  floor: { left: -8, near: 8, far: -8, right: 8 },
  people: [{ id: 'a', x: 0, z: -3, yaw: 0 }],
  responsive: true,
  tables: [],
  cases: [],
  panels: [],
  items: [],
}

test('a planned turn leads the trunk in each direction and yields to a deliberate focus', () => {
  for (const side of [-1, 1]) {
    const w = new World({ ...floor, balanced: true })
    const p = w.body('a')
    w.enqueue('a', { action: 'turn', yaw: side * 2.4 })
    w.advance(6)
    assert(p.yaw * side > 0.36 && p.gaze.yaw * side > 0.4)
    const copy = new World(w.save())
    w.advance(40)
    copy.advance(40)
    assert.deepEqual(w.save(), copy.save())
    assert(Math.abs(p.gaze.yaw) < 0.01)
    w.enqueue('a', { action: 'turn', yaw: 0 })
    w.fixate('a', { yaw: side * 0.51, pitch: 0.31 }, 40)
    w.advance(21)
    assert.equal(p.gaze.yaw, side * 0.51)
  }
})
test('the moving wrist swings opposite the same leg, then settles without snapping into a fold', () => {
  function sample(balanced: boolean, planted = false) {
    const w = new World({ ...floor, balanced, planted })
    const p = w.body('a')
    w.enqueue(
      'a',
      { action: 'walk', to: { x: 0, z: 0 } },
      { action: 'turn', yaw: Math.PI },
      { action: 'wait', ticks: 35 },
      { action: 'walk', to: { x: 2, z: 3 } },
      { action: 'turn', yaw: 0 },
      { action: 'wait', ticks: 36 },
    )
    const hand = () => ['_L', '_R'].map((s) => rig.world('Hand' + s, v()))
    poseBody(rig, w.state, p)
    let before = hand(),
      max = 0,
      span = 0,
      opposed = 0,
      steady = 0
    for (let i = 1; i <= 680; i++) {
      w.step()
      poseBody(rig, w.state, p)
      const hands = hand()
      max = Math.max(max, ...hands.map((f, i) => f.distanceTo(before[i])))
      if (p.motion > 0.95 && Math.abs(p.turn) < 0.001 && i < 150 && i > 55) {
        const arm = hands[0].z - hands[1].z
        const leg = rig.at('Foot_L').z - rig.at('Foot_R').z
        if (Math.abs(leg) > 0.12) {
          steady++
          if (arm * leg < 0) opposed++
        }
        span = Math.max(span, Math.abs(hands[0].x - hands[1].x))
      }
      before = hands
    }
    assert(steady > 25 && opposed >= 0.9 * steady)
    if (balanced) assert.equal(p.carriage?.release, 0)
    return { max, span }
  }
  const prior = sample(false),
    next = sample(true)
  const planted = sample(true, true)
  assert(planted.max < 0.048)
  assert(next.max < prior.max * 0.55 && next.max < 0.048)
  assert(next.span < prior.span - 0.09 && next.span > 0.4)
})
test('a walk interrupted by a hand command keeps its contact and a save keeps the arm state', () => {
  const w = new World({ ...desktop(stone), balanced: true })
  const p = w.body('reader')
  p.carriage!.release = 1
  p.carriage!.swing = 0.8
  const at = { x: 0, y: 1.06 + stone.height, z: 0 }
  w.enqueue('reader', { action: 'reach', hand: 'right', at })
  w.advance(contactTick - 1)
  const copy = new World(w.save())
  for (const session of [w, copy]) {
    session.step()
    poseBody(rig, session.state, session.body('reader'))
    assert(rig.world('Grip_R', v()).distanceTo(v(at.x, at.y, at.z)) < 0.001)
  }
  assert.deepEqual(w.save(), copy.save())
  const invalid = w.save()
  invalid.state.people[0].carriage!.swing = 10
  assert.throws(() => new World(invalid))
})
