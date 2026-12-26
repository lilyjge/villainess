import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Courtesy } from '../src/agent/courtesy.ts'
import { profiles, populate } from '../src/content/setting.ts'
import { Rounds } from '../src/day/rounds.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

test('private lines round-trip only in the local draft', () => {
  const draft = {
    ...workers[0],
    localSpeech: { greet: [' 早安。 ', 'Good morning.'], acknowledge: ['嗯。'] },
  }
  const cast = profiles([draft, workers[1]])
  draft.localSpeech.greet[0] = 'Changed.'
  assert.deepEqual(cast[0].localSpeech, {
    greet: ['早安。', 'Good morning.'],
    acknowledge: ['嗯。'],
  })
  assert.equal(cast[1].localSpeech, undefined)
  assert.deepEqual(populate(room, cast), populate(room, profiles(workers)))
  assert.deepEqual(profiles([{ ...draft, localSpeech: { greet: [] } }]), profiles([workers[0]]))
  for (const localSpeech of [
    1,
    [],
    null,
    { unknown: [] },
    { greet: 'line' },
    { greet: [1] },
    { greet: ['abc', 'abc '] },
    { acknowledge: ['\n'] },
    { greet: ['a\nb'] },
    { greet: ['声'.repeat(49)] },
    { acknowledge: '1234567'.split('') },
  ])
    assert.throws(() => profiles([{ ...draft, localSpeech }]))
})
test('speech waits for the ear, avoids loops and does not repeat lines between occasions', () => {
  const p = new Rounds(workers, 109, room).world.state.people[0]
  const talk = new Courtesy({ greet: ['A', 'B'], acknowledge: ['A'] }, 0)
  assert.equal(talk.consider(1, p, 'greet'), 'A')
  p.ear = { evidence: [{ stream: 'b', audible: 1, masked: 1 }] }
  assert.equal(talk.consider(3, p, 'greet'), undefined)
  p.ear = { evidence: [], focus: { stream: 'b', until: 34 } }
  assert.equal(talk.consider(4, p, 'acknowledge'), undefined)
  delete p.ear
  talk.remember('A', 60)
  p.speechUntil = 74
  assert.equal(talk.consider(76, p, 'greet'), undefined)
  assert.equal(talk.consider(1200, p, 'greet'), 'B')
  assert.equal(talk.consider(1200, p, 'acknowledge'), undefined)
  assert.equal(talk.consider(7260, p, 'acknowledge'), 'A')
})
