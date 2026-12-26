import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Visits } from '../src/agent/visits.ts'
import { profiles, populate } from '../src/content/setting.ts'
import { Rounds } from '../src/day/rounds.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

const here = { x: 0, z: 0 }
const places = {
  West: { x: -4, z: 0 },
  East: { x: 4, z: 0 },
  Outside: { x: 7, z: 0, rest: { x: 7, z: 0.5, y: 0.47 } },
}
function stop(log: Visits, tick: number, place: keyof typeof places) {
  for (let t = tick; t <= tick + 60; t += 10) log.sample(t, places[place], false)
}

test("only pausing by a recognizable destination enters this person's recent stops", () => {
  const mine = new Visits({ destinations: places })
  const yours = new Visits({ destinations: { East: places.East } })
  mine.sample(0, places.West, false)
  mine.sample(40, places.West, false)
  mine.sample(50, places.West, true)
  assert.deepEqual(mine.recent(50), [])
  stop(mine, 80, 'West')
  stop(yours, 80, 'West')
  assert.deepEqual(mine.recent(150), [{ tick: 140, place: 'West' }])
  assert.deepEqual(yours.recent(150), [])
  stop(mine, 200, 'East')
  stop(mine, 300, 'West')
  assert.deepEqual(mine.recent(360), [
    { tick: 360, place: 'West' },
    { tick: 260, place: 'East' },
  ])
  assert.deepEqual(mine.recent(12000), [])
  assert.equal(yours.choose(150, places.East), undefined)
})

test('place preferences, recent visits, fatigue and a blocked attempt compete privately', () => {
  for (let seed = 8; seed < 80; seed++) {
    const make = () => new Visits({ destinations: places, favourite: 'West' }, seed)
    const a = make(),
      b = make()
    assert.deepEqual(a.choose(0, here), { place: 'West', reason: 'preferred' })
    assert.equal(b.choose(0, here, ['legs tiring'])?.place, 'Outside')
    stop(a, 120, 'West')
    assert.notEqual(a.choose(240, here)?.place, 'West')
    assert.equal(a.choose(6000, here)?.place, 'West')
    a.effect({
      actor: 'me',
      tick: 6010,
      kind: 'start',
      command: { action: 'walk', to: places.West },
    })
    a.effect({ actor: 'me', tick: 6040, kind: 'fail', why: 'blocked path' })
    assert.notEqual(a.choose(6300, here)?.place, 'West')
    assert.equal(b.choose(6300, here)?.place, 'West')
    assert.equal(a.choose(7000, here)?.place, 'West')
    assert.deepEqual(a.recent(7000), [{ tick: 180, place: 'West' }])
  }
})

test('a private favourite must be known and can move a worker in a different room', () => {
  const staff = profiles(workers)
  assert.throws(() => profiles([{ ...staff[0], favourite: '  ' }]))
  assert.throws(() => populate(room, [{ ...staff[0], favourite: 'Storage' }]), /favourite/)
  const first = (place: string) => {
    const session = new Rounds([{ ...staff[0], startAt: 'Storage', favourite: place }], 109, room)
    session.step()
    return session.minds[0].destination
  }
  assert.equal(first('Bench'), 'Bench')
  assert.equal(first('Back'), 'Back')
})

test('routines linger, dwelling requires continuous evidence and passing through does not count', () => {
  const a = new Visits({ destinations: places, favourite: 'East' })
  a.sample(0, here, false)
  a.sample(350, places.East, false)
  a.sample(450, places.East, false)
  assert.deepEqual(a.recent(450), [])
  stop(a, 460, 'East')
  assert.deepEqual(a.recent(520), [{ place: 'East', tick: 520 }])
  assert.equal(a.choose(520, places.East), undefined)
  for (let t = 530; t <= 770; t += 10) a.sample(t, places.East, false)
  assert.ok(a.choose(770, places.East))
})
