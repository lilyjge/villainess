import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Address } from '../src/agent/address.ts'
import type { Sound } from '../src/perception/evidence.ts'
import { profiles, populate } from '../src/content/setting.ts'
import { World } from '../src/world/world.ts'
import { validGlance } from '../src/world/acoustics.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

function heard(tick: number, words: string, marked?: Partial<Sound>): Sound {
  return {
    tick,
    words,
    sound: 'voice',
    bearing: 'behind',
    strength: 'clear',
    sense: 'hearing',
    ...marked,
  }
}

test('a private call is independent of either identity, goal, or spectator label', () => {
  const actor = (callWords?: string[]) => profiles([{ ...workers[0], callWords }])
  for (const invalid of [[''], ['oh!'], ['a', 'a'], ['AA\nBB'], ['好'.repeat(49)], [...'abcdefg']])
    assert.throws(() => actor(invalid))
  const trial = populate(room, actor(['掌事姑姑', 'Senior clerk']))
  const p = trial.setup.people[0]
  assert.equal(JSON.stringify(trial.setup).includes('掌事姑姑'), false)
  const profile = trial.profiles!.get(p.id)!
  assert.equal(JSON.stringify(profile.context).includes('掌事姑姑'), false)
  const ear = new Address(profile.callWords, 40)
  assert.equal(ear.hear(heard(10, 'Visitor!')), false)
  assert.equal(ear.hear(heard(20, 'Senior clerks?')), false)
  assert.equal(ear.hear(heard(30, 'Senior, clerk!')), false)
  assert.equal(ear.hear(heard(40, 'Hello, SENIOR   Ｃlerk!')), true)
  assert.equal(ear.takeCue(39), undefined)
  assert.deepEqual(ear.takeCue(40), { heardAt: 40, bearing: 'behind' })
  assert.equal(ear.hear(heard(50, 'good morning.', { continuesAt: 40 })), false)
  assert.equal(ear.takeCue(51), undefined)
  assert.equal(ear.hear(heard(610, '请问掌事姑姑在哪儿？')), true)
  assert.equal(ear.takeCue(970), undefined)
})

test('a split title needs continuous heard units from a single voice', () => {
  const match = (extra: Partial<Sound>, gap?: Sound) => {
    const ear = new Address(['掌事姑姑'], 42)
    assert.equal(ear.hear(heard(40, '我去找掌事', { speaker: 'one' })), false)
    if (gap) assert.equal(ear.hear(gap), false)
    return ear.hear(heard(70, '姑姑？', { speaker: 'one', continuesAt: 40, ...extra }))
  }
  assert.equal(match({}), true)
  assert.equal(match({ speaker: 'two' }), false)
  assert.equal(match({ continuesAt: undefined }), false)
  assert.equal(match({ masked: true }), false)
  assert.equal(match({ strength: 'faint' }), false)
  assert.equal(match({}, heard(50, '', { masked: true })), false)
  assert.equal(match({}, heard(50, '', { sound: 'step' })), true)
})

function setup() {
  const world = new World({
    ...populate(room, workers).setup,
    socialGaze: 'motion',
    responsive: true,
  })
  const p = world.state.people[0]
  p.gaze = { yaw: 0, pitch: 0.05 }
  const ear = new Address(['Clerk'], 23)
  ear.hear(heard(world.state.tick, 'Clerk!'))
  return { world, ear, p }
}

test('a matching word can turn a head once, without aiming through a barrier or altering a task', () => {
  const { world, ear, p } = setup()
  const s = world.state
  assert.equal(ear.step(p, s), true)
  assert.equal(p.glance?.sector, undefined)
  assert.equal(p.glance?.patch, undefined)
  assert.equal(validGlance(p, s), true)
  p.glance!.called = 12345
  assert.equal(validGlance(p, s), false)
  p.glance!.called = 102
  world.advance(8)
  assert.equal(p.gaze.yaw, 0)
  world.advance(58)
  assert.equal(Math.abs(p.gaze.yaw), 1.12)
  const before = structuredClone(p.glance)
  ear.hear(heard(s.tick, 'Clerk!'))
  assert.equal(ear.step(p, s), false)
  assert.deepEqual(p.glance, before)
  world.advance(150)
  assert.equal(p.glance, undefined)
  assert.equal(p.gaze.yaw, 0)
  ear.hear(heard(s.tick, 'Clerk!', { bearing: 'left' }))
  assert.equal(ear.step(p, s), true)
  assert.deepEqual(p.glance?.sector, { side: 1, heading: p.yaw, heard: s.tick })
  assert.equal(validGlance(p, s), true)
})

test('occupied head and hands take priority and the reflex does not queue up', () => {
  for (const block of [
    { fixation: {} },
    { recovery: {} },
    { head: {} },
    { bend: 0.25 },
    { active: { command: { action: 'reach' } } },
    { glance: { indicated: 4 } },
    { speechUntil: 23 },
  ]) {
    const { world, ear, p } = setup()
    assert.ok(ear.takeCue(0))
    assert.equal(ear.step({ ...p, ...block } as typeof p, world.state), false)
    assert.equal(ear.step(p, world.state), false)
  }
})
