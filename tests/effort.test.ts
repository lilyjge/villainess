import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { atEase, comfort, feltWork } from '../src/world/effort.ts'
import { contactTick, hz, type Setup } from '../src/world/types.ts'
import { Sensors } from '../src/perception/sensors.ts'
import { desktop, paper, stone } from '../src/content/reach.ts'

const setup: Setup = {
  interoception: true,
  planted: true,
  floor: { left: -3, right: 3, near: 15, far: -3 },
  people: [{ id: 'a', x: 0, z: 0, yaw: 0 }],
  tables: [{ x: 0, z: -0.616, y: 0, width: 1.6, depth: 0.48, height: 0.45 }],
  panels: [],
  cases: [],
  items: [],
}
const go = { action: 'walk', to: { x: 0, z: 13 } } as const
const sit = { action: 'sit', at: { x: 0, y: 0.45, z: -0.6 } } as const
function body(w: World, id = 'a') {
  const sensors = new Sensors(() => ({ width: 1, height: 1, png: 'fixture', luma: [1] }))
  return sensors.sample(w.state, w.body(id), []).find((o) => o.sense === 'body')!
}
test('breathing changes during real movement and settles without a decision', () => {
  const w = new World(setup),
    p = w.body('a')
  w.enqueue('a', go)
  w.advance(7 * hz)
  assert.ok(p.z > 7)
  assert.deepEqual(body(w).exertion, ['breathing more deeply'])
  assert.ok(p.work!.legs > 0 && p.work!.legs < 0.1)
  const clone = new World(w.save())
  w.advance(40 * hz)
  clone.advance(40 * hz)
  assert.deepEqual(clone.save(), w.save())
  assert.equal(p.z, 13)
  assert.equal(body(w).exertion, undefined)
  const closed = new World(setup)
  closed.enqueue('a', { action: 'walk', to: { x: 0, z: 24 } })
  closed.advance(7 * hz)
  assert.deepEqual(closed.body('a').work, atEase())
  const old = new World({ ...setup, interoception: false })
  old.enqueue('a', go)
  old.advance(7 * hz)
  assert.ok(!Object.hasOwn(old.body('a'), 'work'))
  assert.ok(!Object.hasOwn(body(old), 'exertion'))
})
test('a seated rest recovers more leg effort than standing, a tired walker can continue', () => {
  const [seated, standing, tired, fresh] = Array.from({ length: 4 }, () => new World(setup))
  for (const w of [seated, standing, tired])
    Object.assign(w.body('a').work!, { air: 0.72, legs: 0.82 })
  seated.enqueue('a', sit)
  for (const w of [seated, standing]) w.advance(30 * hz)
  assert.ok(seated.body('a').support)
  assert.ok(seated.body('a').work!.legs < 0.75 * standing.body('a').work!.legs)
  assert.ok(seated.body('a').work!.air < standing.body('a').work!.air)
  assert.deepEqual(body(standing).exertion, ['legs tiring'])
  assert.deepEqual(body(seated).exertion, ['legs working'])
  for (const w of [tired, fresh]) {
    w.enqueue('a', go)
    w.advance(5 * hz)
  }
  assert.ok(comfort(tired.body('a')) < comfort(fresh.body('a')))
  assert.ok(tired.body('a').z < fresh.body('a').z - 0.4)
  tired.advance(14 * hz)
  assert.equal(tired.body('a').z, 13)
})
test('relative load and duration are local to the supporting side', () => {
  for (const item of [paper, stone])
    for (const hand of ['left', 'right'] as const) {
      const carrying = (kg: number, lift: number) => {
        const s = desktop(item)
        s.interoception = true
        s.people[0].lift = lift
        Object.assign(s.items[0], { kg, location: { owner: 'reader', hand } })
        const w = new World(s)
        w.advance(26 * hz)
        assert.equal(body(w, 'neighbour').exertion, undefined)
        return w.body('reader').work!
      }
      const w = carrying(2.99, 3)
      assert.deepEqual(feltWork(w), [hand + ' arm tiring'])
      assert.deepEqual(w, carrying(1.495, 1.5))
      assert.equal(feltWork(carrying(0.1, 3)), undefined)
      assert.deepEqual(feltWork(carrying(1.8, 3)), [hand + ' arm working'])
      assert.equal(w[hand === 'left' ? 'right' : 'left'], 0)
    }
})
test('transfer within a tick shifts the load once regardless of actor order', () => {
  const at = { x: 0, y: 1.2, z: 0 }
  const results = [false, true].map((reversed) => {
    const s = desktop(stone)
    s.interoception = s.timedOffers = true
    if (reversed) s.people.reverse()
    Object.assign(s.items[0], { kg: 2.98, location: { owner: 'reader', hand: 'right' } })
    const w = new World(s)
    w.advance(25 * hz)
    w.enqueue('reader', { action: 'offer', hand: 'right', at })
    w.advance(119)
    w.enqueue('neighbour', { action: 'accept', hand: 'right', at })
    w.advance(contactTick - 1)
    const before = w.body('reader').work!.right
    assert.equal(w.body('neighbour').work!.right, 0)
    w.step()
    assert.ok(w.body('reader').work!.right < before)
    assert.ok(w.body('neighbour').work!.right > 0)
    const contact = w.body('neighbour').work!.right
    w.advance(55 * hz)
    assert.equal(body(w, 'reader').exertion, undefined)
    assert.deepEqual(body(w, 'neighbour').exertion, ['right arm tiring'])
    return [contact, w.body('reader').work, w.body('neighbour').work]
  })
  assert.deepEqual(results[0], results[1])
})
test('saves reject missing, impossible or orphaned effort state', () => {
  for (const change of [
    { left: -0.01 },
    { legs: NaN },
    { phase: 7 },
    { air: 1.1 },
    { right: Infinity },
  ]) {
    const save = new World(setup).save()
    Object.assign(save.state.people[0].work!, change)
    assert.throws(() => new World(save), /effort/)
  }
  const save = new World(setup).save()
  save.state.interoception = false
  assert.throws(() => new World(save), /effort/)
  save.state.interoception = true
  delete save.state.people[0].work
  assert.throws(() => new World(save), /effort/)
})
