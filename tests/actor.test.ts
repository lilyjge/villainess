import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Actor } from '../src/study/actor.ts'
import { perceive } from '../src/study/senses.ts'
import { angle, atStand, clearPath, distance, hall, route, walkable } from '../src/study/plan.ts'

function run(actor: Actor, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); ++i) {
    actor.tick(1 / 60)
    assert(walkable(actor), JSON.stringify(actor.state))
  }
}
test('a reachable path goes around the screen, a direct path cannot', () => {
  const start = { x: -1.26, z: 1.9 },
    end = { x: -1.2, z: -1.2 }
  const path = route(start, end)!
  assert(path.length >= 3)
  assert(!clearPath(start, end))
  assert.deepEqual(path.at(-1), end)
  path.forEach((v, i) => assert(clearPath(i ? path[i - 1] : start, v)))
})
test('all reachable grid points connect to the gallery without crossing walls', () => {
  let count = 0
  for (let x = -6; x <= 6; x += 0.3)
    for (let z = -14; z <= 6; z += 0.3) {
      const target = { x, z }
      if (!walkable(target)) continue
      count++
      const a = route(hall.start, target)
      assert(a, JSON.stringify(target))
      a.forEach((v, i) => assert(clearPath(i ? a[i - 1] : hall.start, v)))
    }
  assert(count > 1000)
})
test('the moon gate can be crossed on foot, no clipping behind the screen', () => {
  const a = new Actor()
  assert(a.command({ action: 'walk', x: -1.29, z: -1.1 }))
  run(a, 8)
  assert.equal(a.action, 'idle')
  const end = { x: -3, z: -12 }
  assert(a.command({ action: 'walk', ...end }))
  run(a, 28)
  assert(distance(a, end) < 0.01)
})
test('bad destinations never interrupt an existing action', () => {
  const a = new Actor()
  assert(a.command({ action: 'listen' }))
  assert(!a.command({ action: 'walk', x: NaN, z: 7 }))
  assert(!a.command({ action: 'walk', x: hall.screen.x, z: hall.screen.z }))
  assert(!a.command({ action: 'return' }))
  assert.equal(a.action, 'listen')
  assert(!a.command({ action: 'face', yaw: NaN }))
  run(a, 3)
  assert.equal(a.action, 'idle')
})
test('the sachet changes hands exactly once, at the stand with the arm extended', () => {
  const a = new Actor()
  for (const action of ['take', 'return'] as const) {
    assert(a.command({ action }))
    let transfers = 0
    for (let i = 0; i < 500; i++) {
      const was = a.carrying
      a.tick(1 / 60)
      if (was !== a.carrying) {
        transfers++
        assert(distance(atStand, a) < 0.001)
        assert(Math.abs(angle(a.yaw - Math.PI)) < 0.002)
        assert(a.pose().reach > 0.999)
      }
    }
    assert.equal(transfers, 1)
    assert.equal(a.carrying, action === 'take')
    assert.equal(a.action, 'idle')
  }
})
test('cancelling before or after contact preserves ownership', () => {
  const a = new Actor()
  assert(a.command({ action: 'take' }))
  run(a, 0.35)
  a.command({ action: 'idle' })
  assert(!a.carrying)
  assert(a.command({ action: 'take' }))
  for (let i = 0; i < 400 && !a.carrying; i++) a.tick(1 / 60)
  assert(a.carrying)
  a.command({ action: 'bow' })
  run(a, 4)
  assert(a.carrying)
  assert(!a.command({ action: 'take' }))
})
test('keyboard input slides safely and the promenade can run for minutes', () => {
  const a = new Actor()
  for (let i = 0; i < 300; i++) a.tick(1 / 60, { x: 1, z: 0.05 })
  assert(walkable(a))
  a.tick(1 / 60)
  assert(a.command({ action: 'stroll' }))
  run(a, 100)
  assert.equal(a.action, 'stroll')
})
test('the screen and the moon gate occlude landmarks from the character’s side', () => {
  const a = new Actor()
  const sees = (id: string) => perceive(a).visible.some((item) => item.id === id)
  Object.assign(a, { x: -1.85, z: 1.19, yaw: Math.PI })
  assert(sees('screen'))
  assert(!sees('gate'))
  a.x = 0
  assert(sees('gate'))
  Object.assign(a, { x: hall.arch.x, z: -12.5, yaw: 0 })
  assert(sees('stand'))
  assert(!sees('sachet'))
  a.x = -3
  assert(!sees('stand'))
})

test('an external controller can sense the sachet, approach, take it and return it', () => {
  const a = new Actor()
  const seesPouch = () => perceive(a).visible.some((o) => o.id === 'sachet')
  assert(!seesPouch())
  assert(a.command({ action: 'face', yaw: 1.95 }))
  run(a, 1)
  assert(seesPouch())
  assert(a.command({ action: 'take' }))
  run(a, 6)
  assert(perceive(a).carrying)
  assert(!seesPouch())
  assert(a.command({ action: 'return' }))
  run(a, 5)
  assert(!perceive(a).carrying)
  assert(a.command({ action: 'face', yaw: Math.PI }))
  run(a, 1)
  assert(seesPouch())
})
