import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faceAt, finishFace, transition } from '../src/world/expression.ts'
import { World } from '../src/world/world.ts'
import { court, cast } from '../src/day/room.ts'

const a = { smile: 0.84, lift: 0.09, widen: 0.06, knit: 0, holdSeconds: 1.1 }
const b = { smile: 0.01, lift: 0.48, widen: 0.3, knit: 0.9, holdSeconds: 1 }
const rest = { smile: 0, lift: 0, widen: 0, knit: 0 }
test('movement ramps up and down, stays in range and resumes from the present shape', () => {
  const pose = transition(undefined, 17, a)!
  assert.deepEqual(faceAt(pose, 17), rest)
  const held = faceAt(pose, 17 + pose.rise + 1)
  assert.equal(held.smile, a.smile)
  assert.deepEqual(faceAt(pose, finishFace(pose)), rest)
  for (let i = 17; i <= finishFace(pose); i++) {
    const replacement = transition(pose, i, b)!
    assert.deepEqual(faceAt(replacement, i), faceAt(pose, i))
    for (let t = i; t <= finishFace(replacement); t++) {
      const f = faceAt(replacement, t)
      for (const k of Object.values(f)) assert.ok(k >= 0 && k <= 1)
      assert.ok(f.lift + f.widen + f.knit <= 1.00000001)
    }
  }
  const relax = transition(pose, 57, { ...rest, holdSeconds: 8 })!
  assert.ok(finishFace(relax) < 57 + 60)
  assert.deepEqual(faceAt(relax, finishFace(relax)), rest)
})
test('two faces, a voice and a walk keep separate timelines through saves and interruption', () => {
  const setup = court(cast.slice(0, 2)).setup
  const w = new World({ ...setup, pacedSpeech: true })
  const [p, q] = w.state.people
  w.enqueue(p.id, { action: 'walk', to: { x: 0.2, z: -3 } })
  w.step()
  assert.ok(w.say(p.id, { volume: 'normal', text: 'I see it.' }))
  assert.ok(w.express(p.id, a))
  assert.ok(w.express(q.id, b))
  w.advance(16)
  assert.equal(p.active?.command.action, 'walk')
  assert.ok(p.utterance)
  const clone = new World(JSON.parse(JSON.stringify(w.save())))
  for (const run of [clone, w]) {
    run.advance(12)
    run.stopCurrent(p.id)
    assert.ok(run.body(p.id).expression)
    run.express(q.id, a)
    run.advance(180)
    assert.equal(run.body(p.id).expression, undefined)
    assert.equal(run.body(q.id).expression, undefined)
  }
  assert.deepEqual(clone.save(), w.save())
  assert.equal(w.events.filter((e) => e.kind === 'expression').length, 3)
})
test('invalid facial movements cannot displace an ongoing gesture', () => {
  const w = new World(court().setup)
  const p = w.state.people[0]
  w.express(p.id, a)
  const save = w.save()
  for (const patch of [
    { holdSeconds: -1 },
    { holdSeconds: 10 },
    { knit: 1.1 },
    { lift: NaN },
    { smile: -0.3 },
    { widen: Infinity },
  ])
    assert.equal(w.express(p.id, { ...b, ...patch }), false)
  assert.deepEqual(save, w.save())
  save.state.people[0].expression!.sustain = Infinity
  assert.throws(() => new World(save), /facial/)
})
