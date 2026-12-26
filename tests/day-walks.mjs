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
    detours = 0,
    longestDetour = 0,
    stopped = 0,
    arrivals = 0,
    nearest = Infinity
  // Retain the equally free walkers from the original passage comparison.
  // --stays exercises the current routine preset including the north hall.
  const plan = process.argv.includes('--stays')
  for (const people of [cast, plan ? qing : qing.map(({ stays, ...role }) => role)]) {
    for (let seed = first; seed < first + count; seed++) {
      const run = new Rounds(
        people,
        seed,
        undefined,
        plan || process.argv.includes('--hall') || process.argv.includes('--bench'),
        process.argv.includes('--bench'),
      )
      const { world } = run
      world.state.passing = passing
      const bodies = world.state.people
      const walking = new Set()
      const traces = bodies.map((p) => ({ x: p.x, z: p.z, wait: 0, best: Infinity, last: 0 }))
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
          // Count elapsed time without meaningful progress along the path.
          // Walking back and forth through a doorway is not standing still.
          if (p.active?.command.action === 'walk' && p.active.path.length) {
            const path = p.active.path
            let remaining = distance(p, path[0])
            for (let j = 1; j < path.length; j++) remaining += distance(path[j - 1], path[j])
            if (remaining + 0.1 < a.best) {
              a.best = remaining
              a.last = tick
            }
            const stalled = tick - a.last
            if (stalled === hz * 4) detours++
            longestDetour = Math.max(longestDetour, stalled)
          } else a.best = Infinity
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
    noProgressOverFourSeconds: detours,
    longestDetourSeconds: +(longestDetour / hz).toFixed(2),
    abandoned: stopped,
    completedWalks: arrivals,
    nearest,
  }
}
const compare = process.argv.includes('--adaptive')
const before = series(compare ? 'yield' : false)
console.log(before)
const after = series(compare ? 'adaptive' : process.argv.includes('--legacy') ? true : 'yield')
console.log(after)
assert.ok(after.longestStillTicks < 3 * hz)
if (after.passing === 'yield' || compare) assert.equal(after.noProgressOverFourSeconds, 0)
if (compare) {
  assert.ok(after.nearest >= 2 * clearance)
  if (count >= 10) assert.ok(after.metres > before.metres * 0.85)
} else if (count >= 5) {
  assert.ok(after.abandoned < before.abandoned * 0.6)
  assert.ok(after.secondsBlocked < before.secondsBlocked * 0.65)
  assert.ok(after.metres > before.metres * 0.85)
}
