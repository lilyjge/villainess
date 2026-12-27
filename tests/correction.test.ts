import assert from 'node:assert/strict'
import { test } from 'node:test'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import { contactTick } from '../src/world/types.ts'
import { suggest } from '../src/world/correction.ts'

function start(load = stone) {
  const setup = desktop(load)
  const goal = { x: 0, y: setup.tables[0].height + load.height, z: 0 }
  const from = { ...goal, x: -0.17 }
  const w = new World(setup)
  const p = w.body('reader')
  assert(w.enqueue(p.id, { action: 'reach', hand: 'right', at: from }))
  w.advance(23)
  return { w, p, a: p.active!, from, goal }
}

test('a visual correction is delayed, speed limited, reversible in replay and never makes contact early', () => {
  for (const load of [paper, stone]) {
    const { w, p, a, from, goal } = start(load)
    const revision = p.revision
    assert.ok(suggest(a, w.state.tick, goal))
    w.advance(5)
    assert.equal(a.contactAt, undefined)
    const copy = new World(w.save())
    w.step()
    assert(Math.abs(a.contactAt!.x - from.x - 0.014) < 1e-10)
    w.advance(contactTick - w.state.tick - 1)
    assert.equal(p.revision, revision)
    assert.equal(
      w.events.some((e) => e.kind === 'transfer'),
      false,
    )
    assert.equal(a.committed, false)
    w.step()
    assert.equal(a.correction, undefined)
    assert.equal(a.committed, true)
    assert.ok(!suggest(a, w.state.tick, from))
    const transfers = w.events.filter((e) => e.kind === 'transfer')
    assert.deepEqual(
      transfers.map((e) => e.tick),
      [contactTick],
    )
    assert.ok('at' in a.command)
    assert.deepEqual(a.command.at, from)
    copy.advance(contactTick - copy.state.tick)
    assert.deepEqual(copy.save(), w.save())
  }
})

test('a last-instant correction can miss, and even perfect guidance cannot create an offer', () => {
  const { w, a, goal } = start()
  w.advance(contactTick - w.state.tick - 6)
  assert(suggest(a, w.state.tick, goal))
  w.advance(6)
  assert(w.events.some((e) => e.kind === 'fail' && e.why === 'miss'))
  const other = start()
  other.w.cancel(other.p.id)
  other.w.enqueue(other.p.id, { action: 'accept', hand: 'right', at: other.from })
  other.w.step()
  assert(suggest(other.p.active!, other.w.state.tick, other.goal))
  other.w.advance(contactTick)
  assert(other.w.events.some((e) => e.kind === 'fail' && e.why === 'no offer'))
  assert(!other.w.events.some((e) => e.kind === 'transfer'))
})
test('a stopped hand discards pending corrections and malformed saves are rejected', () => {
  const { w, p, a, from, goal } = start()
  assert(!suggest(a, w.state.tick, { ...goal, x: NaN }))
  assert(!suggest(a, w.state.tick, { ...goal, x: 0.44 }))
  assert(suggest(a, w.state.tick, goal))
  for (const invalid of [
    { due: 40, at: goal },
    { due: 21, at: goal },
    { due: 25, at: { ...goal, y: 3 } },
  ]) {
    const copy = w.save()
    copy.state.people[0].active!.correction = { waiting: invalid }
    assert.throws(() => new World(copy), /correction/)
  }
  w.cancel(p.id)
  assert.equal(a.correction, undefined)
  assert.equal(a.contactAt, undefined)
  const copy = new World(w.save())
  w.advance(150)
  copy.advance(150)
  assert.deepEqual(copy.save(), w.save())
  assert.ok('at' in a.command)
  assert.deepEqual(a.command.at, from)
  assert(!w.events.some((e) => e.kind === 'transfer'))
})

test('a private visual cue cannot change the clock or carry a hand through a barrier', () => {
  const { w, p, a, goal, from } = start()
  assert(!suggest(a, -1, goal))
  assert(!suggest(a, 23.3, goal))
  assert(suggest(a, w.state.tick, goal))
  assert(!suggest(a, w.state.tick, from))
  w.state.panels.push({ x: 0, z: 0.117, y: 0, width: 1, depth: 0.025, height: 1.9, loss: 20 })
  w.advance(contactTick - w.state.tick)
  assert(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked motion'))
  assert(!w.events.some((e) => e.kind === 'transfer'))
  assert.equal(p.recovery?.active.correction, undefined)
})

test('an interruption retains just the aim reached so far, never a pending suggestion', () => {
  const { w, p, a, goal, from } = start()
  assert(suggest(a, w.state.tick, goal))
  w.advance(10)
  const at = a.contactAt!
  assert(at.x > from.x && at.x < goal.x)
  assert(suggest(a, w.state.tick, from))
  assert(w.interrupt(p.id, 'pause'))
  assert.equal(a.correction, undefined)
  w.advance(85)
  assert(w.resume(p.id))
  w.step()
  assert.deepEqual(p.active?.command, { action: 'reach', hand: 'right', at })
  assert.equal(p.active?.contactAt, undefined)
})
