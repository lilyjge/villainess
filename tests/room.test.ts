import assert from 'node:assert/strict'
import test from 'node:test'
import { World } from '../src/world/world.ts'
import { room } from '../src/room/setup.ts'
import tape from '../room/first.json' with { type: 'json' }
import type { Command } from '../src/world/types.ts'

test('The recorded reach misses, then transfers once after the walk, including across a seek', () => {
  const w = new World(room)
  let resumed: World | undefined
  for (const { start, end, command } of tape) {
    assert.equal(w.state.tick, start)
    assert.ok(w.enqueue('resident', command as Command))
    if (end === 851) {
      w.advance(72)
      resumed = new World(w.save())
      resumed.advance(end - w.state.tick)
    }
    w.advance(end - w.state.tick)
  }
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'fail').map((e) => [e.tick, e.why]),
    [[73, 'out of reach']],
  )
  const contacts = w.events.filter((e) => e.kind === 'transfer')
  assert.equal(contacts.length, 1)
  assert.equal(contacts[0].tick, 765)
  assert.equal(contacts[0].item, 'fruit')
  assert.deepEqual(contacts[0].to, { owner: 'resident', hand: 'left' })
  assert.deepEqual(resumed?.save(), w.save())
})
