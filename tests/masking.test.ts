import assert from 'node:assert/strict'
import { test } from 'node:test'
import { integrate, endUnit, type Ear } from '../src/world/masking.ts'
import { hear } from '../src/world/acoustics.ts'
import { World } from '../src/world/world.ts'

test('level, spatial separation and continuing attention have independent effects', () => {
  const run = (bias: number, angle: number, continued = false) => {
    const a = { stream: 'a', level: 51 + bias, bearing: 0 }
    const b = { stream: 'b', level: 51, bearing: angle }
    const ear: Ear = { evidence: [] }
    if (continued) {
      integrate(ear, 1, [a])
      assert.equal(endUnit(ear, 'a'), false)
    }
    for (let tick = 2; tick <= 22; tick++) integrate(ear, tick, [b, a])
    return [endUnit(ear, 'a'), endUnit(ear, 'b')]
  }
  assert.deepEqual(run(0, 0), [true, true])
  assert.deepEqual(run(5, 0), [false, true])
  assert.deepEqual(run(2, 0), [true, true])
  assert.deepEqual(run(2, 0.9), [false, true])
  assert.deepEqual(run(2, 0, true), [false, true])
})

test('a late glimpse cannot restore a masked phrase and a brief noise cannot erase it', () => {
  for (const ticks of [3, 14]) {
    const talkers = ['one', 'two'].map((stream) => ({ stream, bearing: 0, level: 55 }))
    const ear: Ear = { evidence: [] }
    for (let t = 0; t < 18; t++) integrate(ear, t, t < ticks ? talkers : talkers.slice(0, 1))
    assert.equal(endUnit(ear, 'one'), ticks >= 9)
    assert.equal(endUnit(ear, 'two'), true)
    assert.deepEqual(ear.evidence, [])
    integrate(ear, 99, [])
    assert.equal(ear.focus, undefined)
  }
})

function dialogue(swap: boolean, enabled = true) {
  const voices = [
    { id: 'A', x: 2, z: 0, yaw: 0 },
    { id: 'B', x: -2, z: 0, yaw: 0 },
  ]
  const world = new World({
    people: [{ id: 'listener', x: 0, z: 0, yaw: 0 }, ...(swap ? voices.reverse() : voices)],
    floor: { left: -5, right: 5, near: 5, far: -5 },
    responsive: true,
    pacedSpeech: true,
    competingSpeech: enabled,
    items: [],
    panels: [],
    tables: [],
    cases: [],
  })
  world.say('A', { volume: 'normal', text: 'East. East. East.' })
  world.say('B', { volume: 'normal', text: 'West. West. West.' })
  return world
}

test('a listener can turn toward either voice mid-utterance, with the same result after a seek', () => {
  for (const sign of [-1, 1]) {
    for (const swap of [false, true]) {
      const world = dialogue(swap)
      world.advance(12)
      const copy = new World(world.save())
      const run = (w: World) => {
        const p = w.body('listener')
        const heard = []
        for (let i = 0; i < 90; i++) {
          if (i === 16) {
            assert.equal(p.glance, undefined)
            w.fixate(p.id, { yaw: 1.21 * sign, pitch: 0 })
          }
          const before = w.events.length
          w.step()
          for (const e of w.events.slice(before))
            if (e.kind === 'word') {
              const v = hear(w.state, p, e)
              if (v?.words) heard.push(v.words.trim())
              else {
                assert.ok(v?.masked)
                assert.ok(!v.speaker)
              }
            }
        }
        return heard
      }
      const words = run(world)
      assert.deepEqual(words, run(copy))
      assert.deepEqual(words, [sign > 0 ? 'East.' : 'West.', sign > 0 ? 'East.' : 'West.'])
      assert.deepEqual(copy.save(), world.save())
      assert.equal(copy.body('listener').ear, undefined)
    }
  }
})

test('restore checks the in-progress hearing evidence', () => {
  const world = dialogue(false)
  world.advance(8)
  const save = world.save()
  save.state.people[0].ear!.evidence[0].masked = 88
  assert.throws(() => new World(save), /listening state/)
})

test('legacy speech sees no new state, independent listeners can choose opposite streams', () => {
  const before = dialogue(true, false)
  before.advance(90)
  assert.ok(before.state.people.every((p) => !p.ear))
  assert.ok(before.events.every((e) => e.kind !== 'word' || !e.maskedFor))
  const w = dialogue(false)
  const data = w.save()
  data.state.people.unshift({
    ...structuredClone(data.state.people[0]),
    id: 'other',
    x: 0,
    z: 1,
    voice: 'other',
  })
  const together = new World(data)
  together.fixate('listener', { yaw: -1.18, pitch: 0 })
  together.fixate('other', { yaw: 1.18, pitch: 0 })
  together.advance(30)
  const first = together.events.filter((e) => e.kind === 'word')
  for (const [id, words] of [
    ['listener', 'West.'],
    ['other', 'East.'],
  ]) {
    const sounds = first.map((e) => hear(together.state, together.body(id), e))
    assert.deepEqual(
      sounds.flatMap((s) => (s?.words ? [s.words.trim()] : [])),
      [words],
    )
  }
})
