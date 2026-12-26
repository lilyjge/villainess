// Deterministic paired previews. These local routines make no model calls.
import assert from 'node:assert/strict'
import { Rounds } from '../src/day/rounds.ts'
import { cast } from '../src/day/room.ts'
import qing from '../src/day/qing.json' with { type: 'json' }
import { clearance, distance } from '../src/core/plan.ts'
import { hz } from '../src/world/types.ts'

const count = Number(process.argv[2] ?? 10)
const first = Number(process.argv[3] ?? 109)
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first))
function series(passing) {
  let metres = 0,
    blocked = 0,
    longest = 0,
    stopped = 0,
    arrivals = 0,
    nearest = Infinity
  for (const people of [cast, qing]) {
    for (let seed = first; seed < first + count; seed++) {
      const run = new Rounds(
        people,
        seed,
        undefined,
        process.argv.includes('--hall') || process.argv.includes('--bench'),
        process.argv.includes('--bench'),
      )
      const { world } = run
      world.state.passing = passing
      const bodies = world.state.people
      const walking = new Set()
      const traces = bodies.map((p) => ({ x: p.x, z: p.z, wait: 0 }))
      for (let tick = 1; tick <= 300 * hz; tick++) {
        run.step()
        for (let i = 0; i < bodies.length; i++) {
          const p = bodies[i],
            a = traces[i]
          const d = distance(a, p)
          metres += d
          a.x = p.x
          a.z = p.z
          for (let j = i + 1; j < bodies.length; j++)
            nearest = Math.min(nearest, distance(p, bodies[j]))
          if (p.active?.command.action === 'walk' && d < 0.00005) {
            a.wait++
            longest = Math.max(longest, a.wait)
            if (p.active.blocked) blocked++
          } else a.wait = 0
        }
        for (let i = world.events.length - 1; i >= 0 && world.events[i].tick === tick; i--) {
          const event = world.events[i]
          if (event.kind === 'fail' && event.why === 'blocked path') stopped++
          if (event.kind === 'start' && event.command.action === 'walk') walking.add(event.actor)
          if (event.kind === 'fail') walking.delete(event.actor)
          if (event.kind === 'finish' && walking.delete(event.actor)) arrivals++
        }
      }
    }
  }
  assert.ok(nearest >= 2 * clearance)
  return {
    sessions: 2 * count,
    first,
    passing,
    metres: Math.round(metres),
    secondsBlocked: +(blocked / hz).toFixed(2),
    longestStillTicks: longest,
    abandoned: stopped,
    completedWalks: arrivals,
    nearest,
  }
}
const before = series(false)
console.log(before)
const after = series(true)
console.log(after)
assert.ok(after.longestStillTicks < 3 * hz)
if (count >= 5) {
  assert.ok(after.abandoned < before.abandoned * 0.6)
  assert.ok(after.secondsBlocked < before.secondsBlocked * 0.65)
  assert.ok(after.metres > before.metres * 0.85)
}
