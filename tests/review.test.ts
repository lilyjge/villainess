import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trials, type Trial } from '../src/content/recordings.ts'
import { begin, decisions, inspect, loadArchive } from '../src/review.ts'
import { encode } from '../src/perception/adapter.ts'
import type { Vision } from '../src/perception/sensors.ts'

const pixel: Vision = () => ({
  width: 1,
  height: 1,
  luma: [0],
  png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
})

test('the free room has no script and an unrelated room needs no gallery logic', () => {
  const free = begin(trials[0], pixel, () => {})
  free.advance(300)
  assert.deepEqual(free.world.events, [])
  const trial: Trial = {
    title: 'Spare room',
    setup: {
      people: [{ id: 'visitor', x: 0, z: 0, yaw: 0 }],
      tables: [],
      panels: [],
      cases: [],
      items: [],
    },
    inputs: [{ seat: 0, steps: [{ action: 'walk', to: { x: 1.8, z: -2 } }] }],
  }
  const original = structuredClone(trial)
  const run = begin(trial, pixel, () => {})
  run.advance(420)
  assert.equal(run.world.body('visitor').last, 'arrive')
  assert.deepEqual(trial, original)
  assert.deepEqual(run.input('visitor')?.personal, { goal: '', places: [], memories: [] })
})

test('the gallery examples use the real clock and reopen every decision without new draws', () => {
  for (const trial of trials) {
    const run = begin(trial, pixel, () => {})
    run.advance(trial.stop ?? 240)
    const count = { ...run.counts }
    const tape = loadArchive(JSON.stringify(run.archive()))
    assert.equal(tape.effects.filter((e) => e.kind === 'gap').length, 0)
    const failures = tape.effects.filter((e) => e.kind === 'fail')
    if (trial.title.includes('simultaneous'))
      assert.deepEqual(
        failures.map((e) => e.why),
        ['miss'],
      )
    else assert.deepEqual(failures, [], trial.title)
    for (const [seat, p] of run.world.state.people.entries()) {
      assert(!p.active && !p.queue.length)
      const sequence = decisions(tape.moments, seat)
      for (const w of sequence) {
        const view = inspect(tape.moments, w, w.selected.images.length - 1)
        assert.equal(view.state.tick, w.selected.tick)
        assert.deepEqual(view.packet, encode(w.selected, w.personal))
      }
      const last = sequence.at(-1)!
      assert.deepEqual(encode(last.selected, last.personal), run.input(p.id))
    }
    assert.deepEqual(run.counts, count)
  }
})

test('a fixed camera offset is independent of other witnesses and their names', () => {
  const setup = structuredClone(trials[0].setup)
  const profile = { visualPhase: 4, context: { goal: '', places: [], memories: [] } }
  const options = { title: 'Fixed cadence', profiles: new Map([[setup.people[0].id, profile]]) }
  for (const people of [setup.people, [setup.people[0]]]) {
    const ticks: number[] = []
    const run = begin(
      { ...options, setup: { ...setup, people } },
      (s, p, f) => {
        if (p.id === people[0].id) ticks.push(s.tick)
        return pixel(s, p, f)
      },
      () => {},
    )
    const channel = run.channel(people[0].id)
    run.advance(8)
    channel.inspect = true
    run.advance(channel.sensors.untilNextView(8))
    assert.equal(channel.latest?.selected.tick, 14)
    run.advance(18)
    assert.deepEqual(ticks, [0, 4, 14, 24])
    assert.equal(channel.sensors.untilNextView(24), 10)
  }
})

test('replay requires a historical world moment and an embedded private image', () => {
  const r = begin(trials[0], pixel, () => {})
  const tape = r.archive()
  const image = tape.moments[0].witnesses[0].selected.images[0]
  image.tick = 17
  assert.throws(() => loadArchive(JSON.stringify(tape)), /world frame/)
  image.tick = 0
  image.png = 'absent'
  assert.throws(() => loadArchive(JSON.stringify(tape)), /embedded PNG/)
})
