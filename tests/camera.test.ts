import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ActionCamera } from '../src/day/camera.ts'
import { Rounds } from '../src/day/rounds.ts'
import { World } from '../src/world/world.ts'
import { desktop } from '../src/content/reach.ts'

test('automatic cuts use current public movement and cannot change the world', () => {
  const a = new Rounds(),
    b = new Rounds()
  const auto = new ActionCamera()
  let seat = 0,
    lastCut = -1e6
  const viewed = new Set()
  for (let tick = 0; tick < 60 * 60; tick++) {
    if (tick % 5 === 0) {
      const s = a.world.state
      const result = auto.follow(s, seat)
      seat = result.seat
      viewed.add(seat)
      assert.ok(
        [result.height, result.yaw, result.tilt, result.x, result.y, result.z].every(
          Number.isFinite,
        ),
      )
      if (result.cut) {
        assert.ok(tick - lastCut >= 60)
        lastCut = tick
      }
      assert.deepEqual(a.world.state, b.world.state)
    }
    a.step()
    b.step()
  }
  assert.equal(viewed.size, 5)
  assert.deepEqual(a.world.events, b.world.events)
})
test('a seek reframes active hands and never travels to the position of a distant failed target', () => {
  const w = new World(desktop())
  const auto = new ActionCamera()
  w.enqueue('neighbour', { action: 'reach', at: { x: 130, y: 2, z: 10 }, hand: 'left' })
  w.step()
  const initial = w.save().state
  const a = auto.follow(initial, 0)
  assert.equal(a.seat, 1)
  assert.equal(a.kind, 'hands')
  assert.ok(Math.hypot(a.x, a.z) <= 0.221)
  w.advance(200)
  auto.follow(w.state, 1)
  assert.deepEqual(auto.follow(initial, 0), a)
  const copy = structuredClone(initial)
  copy.people[0].voice = 'unrelated'
  copy.items[0].label = 'something else'
  copy.people[1].id = 'other'
  auto.reset()
  assert.deepEqual(auto.follow(copy, 0), a)
})
