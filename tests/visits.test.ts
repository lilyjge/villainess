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

test('a personal stay counts only repeated stationary evidence and resumes after leaving', () => {
  const plan = { place: 'West', seconds: 3, againAfter: 8 }
  const log = new Visits({ destinations: places, stays: [plan] })
  assert.deepEqual(log.choose(0, here), { place: 'West', reason: 'stay' })
  for (let t = 10; t < 150; t += 10) log.sample(t, places.West, true)
  log.sample(200, places.West, false)
  log.sample(450, places.West, false)
  assert.equal(log.staying(450, places.West)?.ticks, 180)
  assert.equal(log.staying(450, here), undefined)
  for (let t = 460; t <= 550; t += 10) log.sample(t, places.West, false)
  const left = log.staying(550, places.West)!.ticks
  assert.ok(left > 0 && left < 180)
  assert.equal(log.choose(550, places.West), undefined)
  log.sample(560, places.West, true)
  stop(log, 580, 'East')
  assert.deepEqual(log.choose(750, places.East), { place: 'West', reason: 'resume' })
  log.sample(800, places.West, false)
  assert.equal(log.staying(800, places.West)?.ticks, left)
  let tick = 800
  while (log.staying(tick, places.West) && tick < 1100) log.sample((tick += 10), places.West, false)
  assert.ok(tick < 1100 && tick > 800)
  assert.equal(log.staying(tick, places.West), undefined)
  log.sample(tick + 470, places.West, false)
  assert.equal(log.staying(tick + 470, places.West), undefined)
  log.sample(tick + 480, places.West, false)
  assert.equal(log.staying(tick + 480, places.West)?.ticks, 180)
})

test('taking over a worker can interrupt a one-off stay without erasing or restarting it', () => {
  const stay = { place: 'Bench', seconds: 12 }
  const run = new Rounds([{ ...workers[0], startAt: 'Bench', stays: [stay] }], 109, room)
  const p = run.world.state.people[0]
  const mind = run.minds[0]
  const advance = (ticks: number) => {
    for (let i = 0; i < ticks; i++) run.step()
  }
  const left = () => mind.visits.staying(run.world.state.tick, p)?.ticks
  advance(181)
  const remainder = left()!
  assert.ok(remainder < 720 && remainder > 480)
  run.guideSeat(0)
  run.world.enqueue(p.id, { action: 'walk', to: { x: 15, z: -13 } })
  advance(650)
  assert.equal(left(), undefined)
  run.guideSeat()
  advance(2)
  assert.deepEqual(mind.choice, { place: 'Bench', reason: 'resume' })
  for (let i = 0; i < 700 && !left(); i++) run.step()
  assert.ok(left() && left()! <= remainder && left()! > remainder - 30)
  advance(remainder + 120)
  assert.equal(left(), undefined)
  assert.notEqual(mind.visits.choose(run.world.state.tick + 9000, here)?.reason, 'stay')
})

test('stay data is validated, private and separate from the decision channel', () => {
  const s = { place: 'Back', seconds: 21 }
  const draft = { ...workers[0], stays: [s] }
  for (const stays of [
    [s, s],
    [{ ...s, seconds: 0 }],
    [{ ...s, seconds: 1.5 }],
    [{ ...s, againAfter: 4000 }],
    [{ ...s, place: ' ' }],
  ])
    assert.throws(() => profiles([{ ...draft, stays }]))
  assert.throws(() => populate(room, [{ ...draft, knownPlaces: ['Bench'] }]), /known/)
  const day = populate(room, profiles([draft, workers[1]]))
  const actor = day.profiles!.get('a')!
  assert.deepEqual(actor.stays, [s])
  assert.equal(day.profiles!.get('b')!.stays, undefined)
  assert.deepEqual(actor.context, populate(room, workers).profiles!.get('a')!.context)
  draft.stays[0].seconds = 10
  assert.equal(actor.stays![0].seconds, 21)
})

const call = {
  tick: 60,
  sense: 'hearing',
  sound: 'voice',
  words: 'Morning.',
  strength: 'clear',
  bearing: 'behind',
  speaker: 'Worker',
} as const

test('a heard voice belongs to my stop and does not specify where the speaker is', () => {
  const log = new Visits({ destinations: places })
  const quiet = [{ place: 'West', tick: 60 }]
  stop(log, 0, 'West')
  log.hear({ ...call, masked: true }, places.West, false)
  log.hear({ ...call, strength: 'faint' }, places.West, false)
  log.hear(call, places.West, true)
  log.hear(call, places.East, false)
  assert.deepEqual(log.recent(60), quiet)
  log.hear(call, places.West, false)
  const recorded = log.recent(60)
  assert.deepEqual(recorded, [{ ...quiet[0], heardSpeech: { tick: 60, speaker: 'Worker' } }])
  recorded[0].heardSpeech!.speaker = 'Edited'
  assert.equal(log.recent(60)[0].heardSpeech?.speaker, 'Worker')
  log.hear({ ...call, speaker: 'Visitor' }, places.West, false)
  assert.deepEqual(log.recent(60), [{ ...quiet[0], heardSpeech: { tick: 60 } }])
  assert.deepEqual(log.recent(7261), quiet)
  assert.equal(log.recent(10861).length, 0)
})

test('a passing voice cannot create a stop, and quiet on a later visit weakens earlier evidence', () => {
  const log = new Visits({ destinations: places })
  for (let t = 0; t <= 60; t += 10) log.sample(t, places.West, true)
  log.hear(call, places.West, true)
  assert.deepEqual(log.recent(60), [])
  stop(log, 80, 'West')
  log.hear({ ...call, tick: 140 }, places.West, false)
  log.sample(150, places.West, true)
  for (let t = 530; t < 830; t += 10) log.sample(t, places.West, false)
  assert.equal(log.recent(820)[0].heardSpeech?.tick, 140)
  log.sample(830, places.West, false)
  assert.equal(log.recent(830)[0].heardSpeech, undefined)
})

test('a remembered conversation can attract one walker and deter another without shared location data', () => {
  const destinations = { West: places.West, East: places.East }
  let quietChanges = 0
  for (let seed = 17; seed < 110; seed++) {
    function choose(
      socialPreference: 'quiet' | 'company' | undefined,
      heard = true,
      favourite?: string,
    ) {
      const log = new Visits({ destinations, socialPreference, favourite }, seed)
      stop(log, 0, 'West')
      if (heard) log.hear(call, places.West, false)
      return log.choose(1250, here)
    }
    assert.equal(choose(undefined)?.place, 'East')
    assert.deepEqual(choose('company'), { place: 'West', reason: 'company' })
    assert.deepEqual(choose('company', false), choose('quiet', false))
    const avoids = choose('quiet', true, 'West')
    assert.equal(avoids?.place, 'East')
    if (choose(undefined, true, 'West')?.place === 'West') {
      assert.equal(avoids?.reason, 'quiet')
      quietChanges++
    } else assert.equal(avoids?.reason, 'explore')
  }
  assert.ok(quietChanges > 0)
  assert.throws(() => profiles([{ ...workers[0], socialPreference: 'social' }]))
  const setting = populate(
    room,
    profiles([{ ...workers[0], socialPreference: 'company' }, workers[1]]),
  )
  assert.equal(setting.profiles!.get('a')!.socialPreference, 'company')
  assert.equal(setting.profiles!.get('b')!.socialPreference, undefined)
  assert.ok(!JSON.stringify(setting.profiles!.get('a')!.context).includes('company'))
})
