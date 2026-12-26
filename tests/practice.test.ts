import assert from 'node:assert/strict'
import test from 'node:test'
import { contactTick } from '../src/world/types.ts'
import { Rounds } from '../src/day/rounds.ts'
import { aimAt, Practice } from '../src/day/practice.ts'
import { Replay } from '../src/day/tape.ts'
import { LocalLog } from '../src/day/capture.ts'
import { audience } from '../src/day/audience.ts'
import { entries } from '../src/day/journal.ts'
import layout from './fixtures/workroom.json' with { type: 'json' }
import people from './fixtures/workers.json' with { type: 'json' }

test('only points inside the actual eye image are actionable in portrait, landscape and wide windows', () => {
  for (const [w, h] of [
    [390, 844],
    [1024, 640],
    [1980, 842],
  ]) {
    const width = Math.min(w, h * 1.6)
    assert.deepEqual(aimAt(w / 2, h / 2, w, h), [0.5, 0.5])
    assert.ok(aimAt(w / 2 + width * 0.499, h / 2, w, h))
    assert.ok(aimAt(w / 2, h / 2 - width * 0.31, w, h))
    assert.equal(aimAt(w / 2 + width * 0.501, h / 2, w, h), null)
    assert.equal(aimAt(w / 2, h / 2 - width * 0.32, w, h), null)
  }
  assert.equal(aimAt(0, 0, 0, 0), null)
})

test('human control is personal, accommodates looking and speaking mid-walk, and round trips without decisions', () => {
  const run = new Rounds(people, 109, layout)
  const practice = new Practice(run)
  const { state } = run.world
  const [a, b] = state.people
  assert.equal(practice.use({ action: 'bow' }), false)
  assert.throws(() => practice.guide(44))
  practice.guide(0)
  assert.deepEqual(practice.places, ['Back', 'Bench'])
  assert.equal(practice.use({ action: 'walk', place: 'toString' }), false)
  assert.equal(practice.use({ action: 'walk', place: 'Storage' }), false)
  assert.equal(practice.use({ action: 'walk', place: 'Back' }), true)
  const samples = []
  for (let tick = 0; tick < 960; tick++) {
    if (tick === 17) {
      assert.equal(a.active?.command.action, 'walk')
      assert.ok(practice.use({ action: 'look', yaw: 0.27, pitch: 0.12 }))
      assert.equal(a.active.command.action, 'walk')
      assert.ok(a.fixation)
      const voice = { action: 'speak', speech: { text: '您好。', volume: 'normal' } }
      assert.ok(practice.use(voice))
      assert.ok(!practice.use(voice))
    }
    if (tick === 80) {
      assert.ok(practice.use({ action: 'nod' }))
      assert.ok(practice.use({ action: 'smile' }))
      assert.ok(a.expression && a.head)
    }
    if (tick === 132) {
      assert.ok(practice.use({ action: 'stop' }))
      assert.ok(!a.active && !a.queue.length)
    }
    if (tick === 208) {
      assert.notEqual(b.z, layout.stations[1].z)
      assert.ok(run.minds[1].heard.some((c) => c.words))
      practice.guide(1)
      assert.ok(practice.places.includes('Storage'))
      assert.equal(practice.use({ action: 'step', left: 0.2, forward: 0.08 }), true)
    }
    if (tick === 304) practice.guide()
    if (tick % 61 === 0 || [16, 17, 79, 80, 132, 208, 304, 599, 600].includes(tick))
      samples.push(structuredClone(state))
    practice.step()
  }
  const tape = JSON.parse(JSON.stringify(practice.log.export(people, layout)))
  const [spoken] = entries(tape)
  assert.equal(spoken.words, '您好。')
  assert.equal(spoken.tick, 17)
  assert.equal(audience(tape, spoken)[0].sound, 'words')
  const replay = new Replay(tape)
  assert.equal(replay.start, 0)
  assert.equal(replay.end, state.tick)
  for (const s of samples.reverse())
    assert.deepEqual(replay.at(s.tick), JSON.parse(JSON.stringify(s)))
  assert.equal(tape.turns.filter((t) => t.speech).length, 1)
  assert.equal(tape.usage.attempts, 0)
  assert.equal(practice.seat, undefined)
})

test('the hand selector follows a change once, at contact, and never crosses roles', () => {
  for (const ticks of [contactTick - 1, contactTick, contactTick + 1]) {
    const run = new Rounds(people, 109, layout)
    const {
      people: [p],
      items: [block],
    } = run.world.state
    block.location = { owner: p.id, hand: 'right' }
    const guide = new Practice(run)
    guide.guide(0)
    assert.ok(guide.use({ action: 'switch', hand: 'left' }))
    for (let i = 0; i < ticks; i++) guide.step()
    assert.ok(guide.use({ action: 'stop' }))
    const changed = ticks >= contactTick
    assert.equal(guide.takeHandChange(), changed ? 'left' : undefined)
    assert.equal(guide.takeHandChange(), undefined)
    assert.equal(block.location.hand, changed ? 'left' : 'right')
    for (let i = 0; i < 135; i++) guide.step()
    assert.equal(
      entries(guide.log.export(people, layout)).filter((e) => e.kind === 'contact').length,
      changed ? 1 : 0,
    )
    guide.use({ action: 'switch', hand: 'right' })
    for (let i = 0; i < contactTick; i++) guide.step()
    assert.equal(block.location.hand, changed ? 'right' : 'left')
    guide.guide(1)
    assert.equal(guide.takeHandChange(), undefined)
  }
})

test('bounded local history begins at a valid checkpoint, preserving the absolute time for speech and motion', () => {
  const run = new Rounds(people, 174, layout)
  const log = new LocalLog(run, 3)
  const states = []
  for (let i = 0; i < 760; i++) {
    run.step(log.capture)
    if (i > 400) states.push(structuredClone(run.world.state))
  }
  const tape = log.export(people, layout)
  const replay = new Replay(tape)
  assert.ok(replay.start >= 460 && replay.start <= 580)
  assert.throws(() => replay.at(replay.start - 1))
  assert.throws(() => new Replay({ ...tape, local: false }))
  assert.throws(() => new Replay({ ...tape, usage: { ...tape.usage, model: 'test' } }))
  for (const s of states.filter((s) => s.tick >= replay.start))
    assert.deepEqual(replay.at(s.tick), s)
})
