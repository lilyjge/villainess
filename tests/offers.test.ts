import test from 'node:test'
import assert from 'node:assert/strict'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import { Sensors } from '../src/perception/sensors.ts'
import { atGrip } from '../src/world/geometry.ts'
import { contactTick, exchangeTicks, lowerOfferTicks, type Command } from '../src/world/types.ts'

const at = { x: 0, y: 1.2, z: 0 }
function pair(load = paper, timed = true) {
  const setup = desktop(load)
  setup.timedOffers = timed
  const item = setup.items[0]
  item.location = { owner: 'reader', hand: 'right' }
  return new World(setup)
}
const offer: Command = { action: 'offer', at, hand: 'right' }
const take: Command = { action: 'accept', at, hand: 'right' }
const giver = { owner: 'reader', hand: 'right' }
const receiver = { owner: 'neighbour', hand: 'right' }
const item = (w: World) => w.state.items[0]
function fail(w: World) {
  return w.events.filter((e) => e.kind === 'fail').map((e) => e.why)
}
function transfers(w: World) {
  return w.events.filter((e) => e.kind === 'transfer')
}

test('an open handover uses object extent and switches anchors without moving the object', () => {
  for (const load of [paper, stone]) {
    const w = pair(load)
    const grasp = { ...at, x: load.width / 2 - 0.004 }
    const first = atGrip(item(w), at)
    w.enqueue('reader', offer)
    w.advance(337)
    assert.equal(w.body('reader').active?.committed, true)
    w.enqueue('neighbour', { ...take, at: grasp })
    w.advance(contactTick - 1)
    const clone = new World(w.save())
    assert.deepEqual(item(w).location, giver)
    w.step()
    assert.deepEqual(item(w).location, receiver)
    assert.deepEqual(atGrip(item(w), grasp), first)
    assert.equal(w.body('reader').active?.released, 337 + contactTick)
    assert.equal(w.body('reader').last, 'release')
    assert.equal(w.body('neighbour').last, 'grasp')
    assert.equal(
      w.events.filter((e) => e.kind === 'touch' && e.tick === 337 + contactTick).length,
      2,
    )
    w.advance(lowerOfferTicks)
    assert.equal(w.body('reader').active, null)
    w.advance(190)
    clone.advance(191 + lowerOfferTicks)
    assert.deepEqual(w.save(), clone.save())
    assert.deepEqual(fail(w), [])
    assert.equal(transfers(w).length, 1)
  }
})
test('no agreement is implied by an utterance, a late aim, or contact beside a narrow object', () => {
  for (const condition of ['decline', 'late', 'miss', 'early', 'withdraw']) {
    const w = pair(stone)
    w.enqueue('reader', { ...offer, holdTicks: 180 })
    w.advance(condition === 'early' ? 0 : condition === 'late' ? 180 : 160)
    w.say('neighbour', { volume: 'normal', text: 'Thank you.' })
    if (condition !== 'decline')
      w.enqueue('neighbour', { ...take, at: { ...at, x: condition === 'miss' ? 0.053 : 0 } })
    if (condition === 'withdraw') {
      w.advance(30)
      w.stopCurrent('reader')
    }
    w.advance(490)
    assert.deepEqual(item(w).location, giver)
    assert.equal(transfers(w).length, 0)
    assert.deepEqual(fail(w), condition === 'decline' ? [] : ['no offer'])
    assert.ok(!w.body('reader').active)
  }
})
test('a changed grip or panel can stop a handover at final contact', () => {
  for (const problem of ['panel', 'span', 'mass', 'occupied', 'volume']) {
    const w = pair(stone)
    if (problem === 'occupied')
      w.state.items.push({ ...paper, id: 'spare', location: { owner: 'neighbour', hand: 'right' } })
    if (problem === 'volume')
      w.state.panels.push({
        x: 0.047,
        y: 0,
        z: 0,
        width: 0.014,
        height: 2.3,
        depth: 0.125,
        loss: 47,
      })
    w.enqueue('reader', offer)
    w.advance(130)
    if (problem === 'volume') {
      assert.deepEqual(fail(w), ['blocked motion'])
      continue
    }
    w.enqueue('neighbour', take)
    w.advance(55)
    if (problem === 'panel')
      w.state.panels.push({ x: 0, y: 0, z: -0.25, width: 1, height: 2.3, depth: 0.05, loss: 47 })
    if (problem === 'span') w.body('neighbour').span = 0.03
    if (problem === 'mass') w.body('neighbour').lift = 0.1
    w.advance(260)
    assert.deepEqual(item(w).location, giver)
    assert.equal(transfers(w).length, 0)
    assert.deepEqual(fail(w), [
      problem === 'panel' ? 'blocked motion' : problem === 'occupied' ? 'occupied' : 'grip',
    ])
  }
})
test('the remaining offer duration survives interruption and is never renewed by a pause', () => {
  const w = pair()
  assert.equal(w.enqueue('reader', { ...offer, holdTicks: 0 }), false)
  assert.equal(w.enqueue('reader', { ...offer, holdTicks: 18 * 60 + 1 }), false)
  w.enqueue('reader', { ...offer, holdTicks: 270 })
  w.advance(contactTick + 100)
  w.interrupt('reader', 'stepping away')
  assert.deepEqual(w.body('reader').paused?.remaining, [{ ...offer, holdTicks: 170 }])
  w.advance(150)
  w.resume('reader')
  w.advance(contactTick + 170)
  const active = w.body('reader').active!
  assert.equal(active.command.action, 'offer')
  w.interrupt('reader', 'late')
  assert.deepEqual(w.body('reader').paused?.remaining, [])
  w.resume('reader')
  w.advance(450)
  assert.deepEqual(item(w).location, giver)
  assert.equal(w.events.filter((e) => e.kind === 'start').length, 2)
})
test('historical offers keep their earlier clock and contact rule', () => {
  const w = pair(paper, false)
  w.enqueue('reader', offer)
  w.advance(90)
  w.enqueue('neighbour', { ...take, at: { ...at, x: 0.073 } })
  w.advance(2 * exchangeTicks - 90)
  assert.deepEqual(fail(w), ['no offer'])
  assert.equal(w.body('reader').active, null)
  assert.deepEqual(item(w).location, giver)
})

test('the giver can feel an extension, its release and its return without a recipient ID', () => {
  const w = pair()
  const senses = new Sensors(() => ({ width: 1, height: 1, png: 'x', luma: [0] }))
  w.enqueue('reader', offer)
  const report = []
  for (let n = 0; n < 200; n++) {
    if (n === 82) w.enqueue('neighbour', take)
    const first = w.events.length
    w.step()
    const samples = senses.sample(w.state, w.body('reader'), w.events.slice(first))
    for (const e of samples)
      if (e.sense === 'body' && e.offering) {
        report.push([e.tick, e.offering.hand, e.offering.phase, e.hands.right])
        assert.ok(!JSON.stringify(e).includes('neighbour'))
      }
  }
  assert.deepEqual(report, [
    [1, 'right', 'lifting', 'light load'],
    [contactTick, 'right', 'extended', 'light load'],
    [82 + contactTick, 'right', 'lowering', 'empty'],
  ])
})
