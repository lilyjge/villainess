// Equal starts, private preferences, no interpretation of biographies.
// Count actual stops over 5 minutes in the palace and in a second room.
import assert from 'node:assert/strict'
import { Rounds } from '../src/day/rounds.ts'
import { hz } from '../src/core/gait.ts'
import qing from '../src/day/qing.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }
import workshop from './fixtures/workroom.json' with { type: 'json' }

const seeds = Number(process.argv[2] ?? 5)
assert.ok(Number.isSafeInteger(seeds) && seeds >= 1)
for (const [cast, setting, name] of [
  // Isolate preference from scheduled visits to the same place.
  [qing.map(({ stays, ...person }) => person), undefined, 'Plum tree'],
  [workers, workshop, 'Back'],
]) {
  const totals = []
  for (const prefer of [false, true]) {
    const counts = {
      prefer,
      days: seeds,
      initial: 0,
      arrived: 0,
      stoppedTicks: 0,
      visits: 0,
      unique: 0,
      rest: 0,
      blocked: 0,
      sat: 0,
    }
    for (let seed = 640; seed < 640 + seeds; seed++) {
      const residents = structuredClone(cast)
      if (prefer) residents[0].favourite = name
      const day = new Rounds(residents, seed, setting)
      const seen = new Set()
      const recent = []
      const watcher = day.minds[0]
      let last
      for (let t = 0; t < 300 * hz; t++) {
        day.step()
        if (t === 0 && watcher.destination === name) counts.initial++
        if (t % 10 === 0) {
          for (const [seat, m] of day.minds.entries())
            if (m.choice !== recent[seat]) {
              if (m.choice?.reason === 'rest') counts.rest++
              recent[seat] = m.choice
            }
          const current = watcher.visits.recent(t)[0]
          if (current?.tick === t && (last?.place !== current.place || t - last.tick > 2 * hz)) {
            seen.add(current.place)
            counts.visits++
            if (current.place === name) counts.arrived++
          }
          if (current?.tick === t) {
            last = current
            if (current.place === name) counts.stoppedTicks += 10
          }
        }
        const { world } = day
        for (let j = world.events.length - 1; j >= 0 && world.events[j].tick === t + 1; j--) {
          const e = world.events[j]
          if (e.kind === 'fail' && e.why === 'blocked path') counts.blocked++
          if (e.kind === 'start' && e.command.action === 'sit') counts.sat++
        }
      }
      counts.unique += seen.size
      assert.ok(seen.size >= 2)
      if (setting) assert.deepEqual([...seen].sort(), ['Back', 'Bench'])
    }
    console.log(name, counts)
    totals.push(counts)
  }
  assert.equal(totals[1].initial, seeds)
  if (seeds >= 5) {
    assert.ok(totals[1].stoppedTicks > totals[0].stoppedTicks)
    if (!setting) assert.ok(totals[1].arrived > totals[0].arrived)
  }
}
