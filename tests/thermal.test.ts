import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../src/content/physical.ts'
import { releaseForHeat, temperatureStudies } from '../src/content/temperature.ts'
import { skinDigit } from '../src/physical/hand.ts'
import type { Fixture } from '../src/physical/schema.ts'
import { Senses, type Personal } from '../src/physical/senses.ts'
import { skin } from '../src/physical/touch.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

function stack(conductance = 60, height = 0.25): Fixture {
  return {
    name: 'Thermal contact',
    people: [],
    objects: [
      {
        at: [0, 0.1, 0],
        size: [0.4, 0.2, 0.4],
        fixed: true,
        heat: { degrees: 80, capacity: 3, conductance },
      },
      {
        at: [0, height, 0],
        size: [0.1, 0.1, 0.1],
        kg: 0.2,
        heat: { degrees: 20, capacity: 2, conductance },
      },
    ],
  }
}

test('heat follows loaded pairs once per tick across a four-point contact', (t) => {
  const w = new PhysicalWorld(stack())
  t.after(() => w.free())
  w.step()
  assert.equal(w.contacts.length, 4)
  const [hot, cool] = w.thermal!.save()
  // Two 60 W/K surfaces in series give 30 W/K. Two implicit half steps.
  const difference = 60 / (1 + (30 / 120) * (1 / 3 + 1 / 2)) ** 2
  assert(Math.abs(hot - cool - difference) < 1e-12)
  assert(Math.abs(3 * hot + 2 * cool - 280) < 1e-12)
  w.advance(120)
  for (const temp of w.thermal!.save()) assert(Math.abs(temp - 56) < 1e-10)
  for (const fixture of [stack(0), stack(60, 0.9)]) {
    const still = new PhysicalWorld(fixture)
    t.after(() => still.free())
    still.advance(10)
    assert.deepEqual(still.thermal!.save(), [80, 20])
  }
  const fast = new PhysicalWorld(stack(1e120))
  t.after(() => fast.free())
  fast.step()
  for (const temp of fast.thermal!.save()) assert(Math.abs(temp - 56) < 1e-10)
})

test('invalid reservoirs and temperatures fail to load and legacy saves stay unchanged', (t) => {
  for (const change of [
    { degrees: -300 },
    { capacity: 0 },
    { conductance: -1 },
    { degrees: NaN },
    { capacity: Infinity },
  ]) {
    const f = stack()
    Object.assign(f.objects![0].heat!, change)
    assert.throws(() => new PhysicalWorld(f), /thermal reservoir/)
  }
  const w = new PhysicalWorld(stack())
  t.after(() => w.free())
  const tape = w.save()
  for (const temperatures of [undefined, [44], [NaN, 20], [81, 20], [20, 19]])
    assert.throws(
      () => new PhysicalWorld(tape.fixture, { ...tape, temperatures }),
      /thermal history/,
    )
  const f = stack()
  f.objects!.forEach((o) => delete o.heat)
  const old = new PhysicalWorld(f)
  t.after(() => old.free())
  assert(!('temperatures' in old.save()))
  assert.throws(
    () => new PhysicalWorld(f, { ...old.save(), temperatures: [80, 20] }),
    /thermal history/,
  )
})

function withoutTemperature(view: Personal) {
  view.body?.touch.forEach((touch) => delete touch.skinC)
  return view
}

for (const [hot, insulated] of [
  [temperatureStudies[0], temperatureStudies[1]],
  [temperatureStudies[2], temperatureStudies[3]],
]) {
  test(hot.fixture.name + ' changes the choice only through delayed skin temperature', (t) => {
    const w = start({ ...hot, commands: insulated.commands })
    const control = start(insulated)
    const sense = new Senses(w),
      other = new Senses(control)
    t.after(() => {
      w.free()
      control.free()
    })
    let warmed = 0,
      measured = 0,
      released = 0,
      peak = 0
    for (let tick = 1; tick <= hot.duration; tick++) {
      w.step()
      control.step()
      sense.sample(w)
      other.sample(control)
      const b = other.read(0)
      assert.equal(releaseForHeat(b), undefined)
      for (const reading of b.body?.touch ?? []) peak = Math.max(peak, reading.skinC!)
      if (released) continue
      const a = sense.read(0)
      const fingers = skin(w, 0).filter((touch) => skinDigit.test(touch.segment))
      const hottest = Math.max(32, ...fingers.map((touch) => touch.skinC!))
      if (!warmed && hottest > 32) warmed = tick
      if (!measured && hottest >= 40) measured = tick
      if (!warmed || tick < warmed + 2) assert.deepEqual(a, b)
      const request = releaseForHeat(a)
      if (request) {
        released = tick
        assert.equal(a.body?.tick, measured)
        assert.equal(released, measured + 2)
        assert(w.at('loose0')[1] > 1.18)
        assert(w.request(0, request))
      }
      assert.deepEqual(withoutTemperature(a), withoutTemperature(b))
      assert.equal(releaseForHeat(a), undefined)
    }
    assert(released > 0 && peak > 32 && peak < 33)
    assert.deepEqual(w.commands, hot.commands)
    assert(w.at('loose0')[1] < 1.04)
    assert(control.at('loose0')[1] > 1.18)
    assert(w.thermal!.degrees(w.body('loose0'))! < 54)
    assert.equal(w.thermal!.degrees(w.body('p0_IndexTip_L')), 32)
  })
}

test('the pending heat signal survives restore and the operator may ignore it', (t) => {
  const [hot, insulated] = temperatureStudies
  const w = start({ ...hot, commands: insulated.commands })
  const sense = new Senses(w)
  t.after(() => w.free())
  while (w.tick < hot.commands.at(-1)!.at - 1) {
    w.step()
    sense.sample(w)
  }
  assert.equal(releaseForHeat(sense.read(0)), undefined)
  const tape = JSON.parse(JSON.stringify(w.save()))
  const replay = new PhysicalWorld(tape.fixture, tape)
  const next = new Senses(replay, sense.save())
  const held = new PhysicalWorld(tape.fixture, tape)
  t.after(() => {
    replay.free()
    held.free()
  })
  for (const [world, listener] of [
    [w, sense],
    [replay, next],
  ] as const) {
    world.step()
    listener.sample(world)
    const request = releaseForHeat(listener.read(0))
    assert(request && world.request(0, request))
    world.advance(hot.duration - world.tick)
  }
  assert.deepEqual(w.save(), replay.save())
  held.advance(hot.duration - held.tick)
  assert(held.at('loose0')[1] > 1.18 && w.at('loose0')[1] < 1.04)
  assert.deepEqual(held.commands, insulated.commands)
})
