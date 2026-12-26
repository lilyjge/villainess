import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forecast } from '../src/day/usage.ts'

test('the setup budget counts all residents, probes and partial intervals before applying the cap', () => {
  const normal = forecast(5, 90, 5, 145)
  assert.equal(normal.turns, 90)
  assert.equal(normal.calls, 106)
  assert.equal(normal.limited, false)
  assert.equal(normal.storage, 590)
  assert.equal(normal.lowK, 322)
  assert.equal(normal.highK, 531)
  const small = forecast(3, 11, 5, 8)
  assert.equal(small.turns, 9)
  assert.equal(small.calls, 8)
  assert.equal(small.lowK, 19)
  assert.equal(small.highK, 32)
  assert.equal(small.limited, true)
  assert.equal(forecast(1, 10, 5, 100).calls, 5)
  const mixed = forecast(5, 90, 5, 145, 3)
  assert.equal(mixed.calls, 44)
  assert.equal(mixed.storage, normal.storage)
  assert.equal(mixed.turns, 36)
  const free = forecast(5, 90, 5, 145, 5)
  assert.equal(free.calls, 0)
  assert.equal(free.highK, 0)
  assert.equal(free.storage, normal.storage)
})
