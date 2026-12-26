import assert from 'node:assert/strict'
import test from 'node:test'
import { recordRoutines } from '../src/day/capture.ts'
import { Practice } from '../src/day/practice.ts'
import { entries } from '../src/day/journal.ts'
import { audience } from '../src/day/audience.ts'
import { Listener } from '../src/day/listener.ts'
import { Replay } from '../src/day/tape.ts'
import { Rounds } from '../src/day/rounds.ts'
import { localStart, playLocally } from '../src/day/resume.ts'
import { court } from '../src/day/room.ts'
import { World } from '../src/world/world.ts'
import layout from './fixtures/low.json' with { type: 'json' }
import visitors from './fixtures/workers.json' with { type: 'json' }

test('local play from a recording preserves mid-reach, original time and the contact boundary', () => {
  const tape = recordRoutines(20)
  const original = JSON.stringify(tape)
  const source = new Replay(tape)
  for (const tick of [91, 92, 93, 672, 673, 674]) {
    const start = localStart(tape.cast, undefined, source.at(tick))
    const run = playLocally(start)
    const local = new Practice(run)
    local.guide(1, true)
    assert.deepEqual(run.world.state.people[1], source.at(tick).people[1])
    assert.deepEqual(run.world.state.items, source.at(tick).items)
    for (let i = 0; i < 90; i++) local.step()
    const fresh = local.log.export(start.residents, start.setting)
    const continued = new Replay(fresh)
    assert.equal(continued.start, tick)
    assert.equal(continued.end, tick + 90)
    assert.equal(fresh.usage.attempts, 0)
    assert.deepEqual(
      entries(fresh)
        .filter((e) => e.kind === 'contact')
        .map((e) => e.tick),
      [92, 673].filter((t) => t > tick && t <= tick + 90),
    )
    for (const t of [tick + 70, tick, tick + 1]) {
      assert.deepEqual(continued.at(t).items, source.at(t).items)
    }
    assert.deepEqual(playLocally(start).world.state.items, source.at(tick).items)
  }
  assert.equal(JSON.stringify(tape), original)
})

test('a continuation cannot see future decisions or depend on a replay cursor', () => {
  const tape = recordRoutines(15)
  const cursor = new Replay(tape)
  const start = localStart(tape.cast, undefined, cursor.at(60))
  cursor.at(100)
  tape.turns.push({ seat: 1, tick: 101, thought: 'private', result: { status: 'finished' } })
  tape.cast[1].goal = 'changed later'
  const local = playLocally(start)
  const player = new Practice(local)
  player.guide(1, true)
  assert.equal(local.world.state.tick, 60)
  assert.ok(player.use({ action: 'stop' }))
  for (let t = 0; t < 115; t++) player.step()
  const copy = player.log.export(start.residents)
  assert.equal(entries(copy).filter((e) => e.kind === 'contact').length, 0)
  assert.ok(!copy.turns.some((t) => t.thought))
  assert.notEqual(copy.cast[1].goal, tape.cast[1].goal)
  assert.deepEqual(local.world.state.items, cursor.at(60).items)
  assert.notDeepEqual(local.world.state.items, cursor.at(130).items)
})

test('a saved partial line retains only units that still have to sound', () => {
  const source = new Rounds(visitors, 109, layout)
  const w = source.world
  assert.ok(w.say('b', { text: 'Wait. 好。', volume: 'normal' }))
  const t = w.body('b').utterance!.parts[0].tick
  const last = w.body('b').utterance!.parts.at(-1)!.tick
  w.advance(t)
  const start = localStart(visitors, layout, w.state)
  const run = playLocally(start)
  const p = new Practice(run)
  p.guide(0, true)
  assert.deepEqual(p.places, ['Back', 'Bench'])
  for (let n = t; n < last + 10; n++) p.step()
  const saved = p.log.export(start.residents, start.setting)
  const lines = entries(saved)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].words.trim(), '好。')
  assert.equal(audience(saved, lines[0])![0].text, '好。')
  const lens = new Listener(saved.cast, saved.frames[0], saved)
  assert.deepEqual(lens.at(last - 1, 0), [])
  assert.equal(lens.at(last, 0)[0].text, '好。')
  assert.equal(new Replay(saved).start, t)
  assert.throws(() => localStart(visitors, undefined, w.state))
  const bad = structuredClone(start)
  bad.moment!.people[0].id = 'different'
  assert.throws(() => playLocally(bad))
})

test('the early wing keeps its real layout, poses and possessions and can hear new speech', () => {
  const source = new World(court().setup)
  source.advance(2)
  const people = recordRoutines(1).cast
  const start = localStart(people, undefined, source.state)
  const copy = playLocally(start)
  assert.ok(!('North hall' in copy.known(0)))
  assert.ok(copy.world.state.pacedSpeech && copy.world.state.lowReach)
  assert.equal(copy.world.state.life, source.state.life)
  assert.equal(copy.world.state.tick, 2)
  assert.equal(source.state.pacedSpeech, undefined)
  assert.deepEqual(copy.world.state.panels, source.state.panels)
  assert.ok(copy.world.say(copy.world.state.people[0].id, { text: 'Hello.', volume: 'normal' }))
  assert.ok(copy.world.state.people[0].utterance)
})
