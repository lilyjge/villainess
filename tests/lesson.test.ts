import { test } from 'node:test'
import assert from 'node:assert/strict'
import roles from '../src/day/qing.json' with { type: 'json' }
import { Practice } from '../src/day/practice.ts'
import { Rounds } from '../src/day/rounds.ts'
import { maxSteps, lesson, type Lesson } from '../src/content/lesson.ts'
import { profiles } from '../src/content/setting.ts'
import { Replay, readTape } from '../src/day/tape.ts'
import { remember } from '../src/perception/cue.ts'
import { Matrix4 } from 'three'
import { fieldSize } from '../src/perception/pursuit.ts'
import { distance } from '../src/core/plan.ts'
const resident = roles[0]
const size = fieldSize.width * fieldSize.height
const cue = remember(
  {
    tick: 0,
    frame: 1,
    rgb: new Uint8Array(size * 3),
    depth: new Float32Array(size).fill(0.95),
    inverse: new Matrix4(),
    near: 0.036,
    far: 54,
  },
  [0.55, 0.5],
)!
const move = { action: 'walk', place: 'Courtyard' } as const
const speech = { text: 'Hello', volume: 'normal' } as const
const point = { target: { action: 'point', hand: 'left' }, cue, yaw: 0, pitch: 0.69 } as const
const cast = (lesson: Lesson) => [{ ...resident, lesson }]
const run = (example: Lesson) => new Rounds(cast(example))

test('a lesson is bounded, detached and contains neither arbitrary commands nor hidden world targets', () => {
  const steps: Lesson = [
    { move },
    point,
    { move: { action: 'bow' } },
    { move: { action: 'speak', speech } },
  ]
  const parsed = profiles(cast(steps))
  assert.deepEqual(parsed[0].lesson, steps)
  assert.notEqual(parsed[0].lesson![1], point)
  for (const invalid of [
    [],
    Array(maxSteps + 1).fill(steps[0]),
    [{}],
    [{ move: { action: 'teleport' } }],
    [{ move: { ...move, to: { x: 0, z: 0 } } }],
    [{ ...point, target: { ...point.target, id: 'who' } }],
    [{ ...point, cue: { ...cue, patch: [1, 2, 3] } }],
    [{ ...point, yaw: NaN }],
    [{ ...point, cue: { ...cue, world: [] } }],
    [{ move: { action: 'speak', speech: { ...speech, volume: 'broadcast' } } }],
    [{ move: { action: 'step', left: 5, forward: 0 } }],
    [{ move: { action: 'turn', by: Infinity } }],
    [{ move: { action: 'release', side: 'right', power: 11 } }],
    [{ ...point, target: { action: 'slide', hand: 'left', shift: [1, 2] } }],
    [{ ...point, target: { action: 'write', hand: 'left', text: 'hi', size: 1 } }],
  ]) {
    assert.throws(() => lesson(invalid as Lesson))
  }
  assert.throws(
    () => new Rounds([{ ...resident, knownPlaces: ['Plum tree'], stays: [], lesson: steps }]),
    /places known/,
  )
})
test('an example uses time, actual travel and speech and the recording seeks independently', () => {
  const model = new Rounds([resident]),
    operator = new Practice(model)
  operator.guide(0)
  assert.ok(operator.demonstrate())
  assert.equal(operator.canTry, false)
  assert.ok(operator.use(move))
  assert.equal(operator.use({ action: 'nod' }), false)
  const p = model.world.state.people[0]
  for (let i = 0; i < 720; i++) operator.step()
  assert.equal(operator.canTry, true)
  assert.ok(operator.use({ action: 'speak', speech }))
  assert.equal(operator.canTry, false)
  for (let i = 0; i < 180; i++) operator.step()
  assert.ok(operator.use({ action: 'bow' }))
  for (let i = 0; i < 300; i++) operator.step()
  assert.ok(operator.canTry)
  const example = operator.example!.steps
  assert.deepEqual(example, [
    { move },
    { move: { action: 'speak', speech } },
    { move: { action: 'bow' } },
  ])
  const next = run(example),
    practice = new Practice(next)
  const poses = []
  while (!next.minds[0].repeat!.result && poses.length < 1000) {
    practice.step()
    poses.push(JSON.stringify(next.world.state))
  }
  assert.match(next.minds[0].repeat!.result!.text, /Finished 3/)
  const person = next.world.state.people[0]
  assert.ok(distance(person, p) < 0.01)
  assert.ok(distance(person, next.known(0).Courtyard) < 0.09)
  const saved = practice.log.export(cast(example))
  assert.deepEqual(
    saved.turns.filter((t) => t.speech).map((t) => t.speech),
    [speech],
  )
  const replay = new Replay(readTape(JSON.parse(JSON.stringify(saved))))
  for (const [i, value] of poses.entries()) assert.equal(JSON.stringify(replay.at(i + 1)), value)
})
test('missing sight ends an example without issuing a blind substitute or later speech', () => {
  const r = run([{ move: { action: 'nod' } }, point, { move: { action: 'speak', speech } }])
  for (let i = 0; i < 320; i++) r.step()
  assert.match(r.minds[0].repeat!.result!.text, /2\/3 · no picture/)
  assert.equal(r.world.events.filter((e) => e.kind === 'gesture').length, 1)
  assert.ok(
    !r.world.events.some(
      (e) => e.kind === 'voice' || (e.kind === 'start' && e.command.action === 'point'),
    ),
  )
  assert.ok(r.world.events.some((e) => e.kind === 'start' && e.command.action === 'walk'))
})
test('failure, takeover and stopping retain completed movement without repeating it', () => {
  const r = run([
    { move: { action: 'step', forward: 0.36, left: 0 } },
    { move: { action: 'release', side: 'right', power: 0 } },
    { move: { action: 'speak', speech } },
  ])
  const start = { ...r.world.state.people[0] }
  for (let i = 0; !r.minds[0].repeat!.result && i < 350; i++) r.step()
  assert.match(r.minds[0].repeat!.result!.text, /empty hand/)
  assert.ok(distance(start, r.world.state.people[0]) > 0.29)
  assert.ok(!r.world.events.some((e) => e.kind === 'voice'))
  const other = run([{ move }, { move: { action: 'speak', speech } }])
  for (let i = 0; i < 90; i++) other.step()
  const practice = new Practice(other)
  practice.guide(0)
  assert.match(other.minds[0].repeat!.result!.text, /manual control/)
  for (let i = 0; i < 100; i++) practice.step()
  assert.ok(practice.demonstrate())
  practice.key('q', true)
  for (let i = 0; i < 100; i++) practice.step()
  practice.key('a', true)
  practice.use({ action: 'stop' })
  assert.equal(practice.example!.steps.length, 1)
  assert.equal(practice.example!.ended, 'stopped')
  assert.equal(practice.use({ action: 'bow' }), false)
  practice.guide(undefined)
  assert.equal(practice.example, undefined)
})
