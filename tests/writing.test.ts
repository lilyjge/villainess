import test from 'node:test'
import assert from 'node:assert/strict'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import { contactTick, type Item } from '../src/world/types.ts'
import { glyphTicks, type Lettering } from '../src/world/writing.ts'

function desk(base = paper, units = 8) {
  const s = desktop(base)
  const sheet = s.items[0]
  sheet.marks = []
  const tool: Item = {
    id: 'point',
    label: 'dark stick',
    width: 0.014,
    depth: 0.014,
    height: 0.102,
    kg: 0.02,
    grip: 0.014,
    color: 0xaa7543,
    pigment: { units, color: 0x123348 },
    location: { owner: 'reader', hand: 'right' },
  }
  s.items.push(tool)
  return s
}
const line = (base = paper, text = '甲乙丙'): Lettering => ({
  action: 'write',
  hand: 'right',
  size: 0.025,
  text,
  at: { x: 0, y: 1.06 + base.height, z: 0 },
})
const message = (w: World) => w.state.items[0].marks!.map((g) => g.char).join('')
const until = (n: number) => contactTick + n * glyphTicks

test('mark on two different surfaces with finite pigment, at the actual contact times', () => {
  for (const medium of [paper, stone]) {
    const w = new World(desk(medium, 3))
    assert.ok(w.enqueue('reader', line(medium)))
    w.advance(until(1) - 1)
    assert.equal(message(w), '')
    w.step()
    assert.equal(message(w), '甲')
    assert.equal(w.state.items[1].pigment!.units, 2)
    const other = new World(w.save())
    w.advance(glyphTicks * 2 + 50)
    other.advance(glyphTicks * 2 + 50)
    assert.deepEqual(other.save(), w.save())
    assert.equal(message(w), '甲乙丙')
    assert.equal(w.state.items[1].pigment!.units, 0)
    const events = w.events.filter((e) => e.kind === 'mark')
    assert.deepEqual(
      events.map((e) => e.tick),
      [until(1), until(2), until(3)],
    )
    assert.equal(events.filter((e) => e.first).length, 1)
    assert.deepEqual(
      w.state.items[0].marks!.map((g) => g.x),
      [-0.025, 0, 0.025],
    )
    assert.equal(w.body('reader').active, null)
    assert.equal(w.body('reader').last, 'contact')
    w.enqueue('neighbour', { action: 'reach', hand: 'left', at: line(medium).at })
    w.advance(140)
    assert.deepEqual(w.state.items[0].location, { owner: 'neighbour', hand: 'left' })
    assert.equal(message(w), '甲乙丙')
  }
})

test('an interrupted line resumes in place, skipping completed marks and spaces', () => {
  for (const count of [0, 1, 2, 3, 4]) {
    const w = new World(desk())
    const full = new World(desk())
    for (const target of [w, full]) target.enqueue('reader', line(paper, 'A BC'))
    full.advance(400)
    w.advance(until(count) + 5)
    w.interrupt('reader', 'pause')
    w.advance(52)
    assert.equal(message(w), 'A BC'.slice(0, count).replaceAll(' ', ''))
    w.resume('reader')
    w.advance(400)
    assert.equal(message(w), 'ABC')
    assert.equal(w.state.items[1].pigment!.units, 5)
    const marks = w.state.items[0].marks!
    for (const [i, g] of marks.entries()) {
      const target = full.state.items[0].marks![i]
      assert.ok(Math.hypot(g.x - target.x, g.z - target.z) < 1e-10)
      assert.equal(g.yaw, target.yaw)
    }
  }
})
test('dry tool, blocked surface, exhaustion and a missed edge preserve earlier effects', () => {
  for (const cause of [
    'empty',
    'dry',
    'insufficient',
    'edge',
    'blocked',
    'far',
    'wrong material',
    'cancel',
  ]) {
    const s = desk(paper, cause === 'insufficient' ? 1 : 3)
    const c = line()
    if (cause === 'empty') s.items.pop()
    if (cause === 'dry') delete s.items[1].pigment
    if (cause === 'wrong material') delete s.items[0].marks
    if (cause === 'edge') c.at.x = 0.072
    if (cause === 'far') s.people[0].z += 0.32
    if (cause === 'blocked') {
      s.items[0].bearingKg = 2
      s.items.push({ ...stone, location: { at: { ...c.at } } })
    }
    const w = new World(s)
    w.enqueue('reader', c)
    if (cause === 'cancel') {
      w.advance(until(1) + 13)
      w.cancel('reader')
    }
    w.advance(410)
    const expected =
      cause === 'edge' ? '甲乙' : cause === 'insufficient' || cause === 'cancel' ? '甲' : ''
    if (cause !== 'wrong material') assert.equal(message(w), expected, cause)
    assert.equal(
      w.events.some((e) => e.kind === 'fail'),
      cause !== 'cancel',
    )
    assert.equal(w.events.filter((e) => e.kind === 'mark').length, expected.length)
  }
})
test('a second hand can remove the paper midway through a line without gaining the rest', () => {
  const w = new World(desk())
  w.enqueue('reader', line())
  w.advance(glyphTicks + 9)
  w.enqueue('neighbour', { action: 'reach', at: { ...line().at, x: 0.07 }, hand: 'left' })
  w.advance(300)
  assert.equal(message(w), '甲')
  assert.equal(w.state.items[1].pigment!.units, 7)
  assert.equal(w.body('neighbour').last, 'grasp')
  assert.equal(w.events.find((e) => e.kind === 'fail')?.actor, 'reader')
})
test('one surface, two writing directions, no author identity stored in the object', () => {
  const s = desk()
  s.items.push({
    ...s.items[1],
    id: 'second',
    pigment: { color: 5, units: 6 },
    location: { owner: 'neighbour', hand: 'left' },
  })
  const w = new World(s)
  w.enqueue('reader', { ...line(paper, 'AB'), at: { ...line().at, z: 0.02 } })
  w.enqueue('neighbour', { ...line(paper, '丙丁'), at: { ...line().at, z: -0.02 }, hand: 'left' })
  w.advance(250)
  const marks = w.state.items[0].marks!
  assert.equal(marks.length, 4)
  assert.deepEqual(
    marks.map((g) => g.yaw),
    [Math.PI, 0, Math.PI, 0],
  )
  assert.deepEqual(
    marks.map((g) => Math.sign(g.x)),
    [-1, 1, 1, -1],
  )
  assert.ok(!JSON.stringify(marks).includes('reader'))
})
test('reject malformed lettering, out of bounds marks and impossible pigments', () => {
  const w = new World(desk())
  for (const text of ['', '\nA', 'X\nY', 'a '.repeat(9), '\u200f', ' ', 'A '])
    assert.ok(!w.enqueue('reader', line(paper, text)))
  for (const size of [0, NaN, 0.08]) assert.ok(!w.enqueue('reader', { ...line(), size }))
  const s = desk()
  s.items[0].marks!.push({ x: 0.088, z: 0, size: 0.02, char: 'X', color: 0, yaw: 0 })
  assert.throws(() => new World(s), /item/)
  s.items[0].marks = []
  s.items[1].pigment!.units = -1
  assert.throws(() => new World(s), /item/)
})

test('solid implements cannot simultaneously occupy the same space', () => {
  const s = desk()
  s.items.push({
    ...s.items[1],
    id: 'other',
    pigment: { color: 5, units: 6 },
    location: { owner: 'neighbour', hand: 'left' },
  })
  const w = new World(s)
  w.enqueue('reader', line(paper, 'A'))
  w.enqueue('neighbour', { ...line(paper, 'B'), hand: 'left' })
  w.advance(240)
  assert.equal(message(w), 'A')
  assert.equal(w.events.find((e) => e.kind === 'fail')?.why, 'obstruction')
  assert.equal(w.state.items[2].pigment!.units, 6)
})
test('a writing save validates the number of finished glyphs against the world clock', () => {
  const w = new World(desk())
  w.enqueue('reader', line())
  for (let i = 1; i < 270; i++) {
    w.step()
    const save = w.save()
    assert.ok(new World(save))
    if (save.state.people[0].active?.writing) {
      save.state.people[0].active.writing.done++
      assert.throws(() => new World(save), /writing/)
    }
  }
})

test('a narrow unmarked cylinder stays centred when grasped at one edge', () => {
  for (const hand of ['right', 'left'] as const) {
    const s = desktop(stone)
    const item = s.items[0]
    delete item.finish
    Object.assign(item, { shape: 'cylinder', width: 0.014, depth: 0.014, height: 0.1, grip: 0.014 })
    const w = new World(s)
    w.enqueue('reader', { action: 'reach', hand, at: { x: 0.0069, y: 1.115, z: 0 } })
    w.advance(contactTick)
    const held = w.state.items[0]
    assert.deepEqual(held.location, { owner: 'reader', hand })
    assert.equal(held.anchor!.x, 0)
    assert.equal(held.anchor!.z, 0)
    assert.ok(Math.abs(held.anchor!.y - 0.055) < 1e-8)
    assert.deepEqual(w.body('reader').active!.contactAt, { x: 0, y: 1.115, z: 0 })
  }
})
