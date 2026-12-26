// Measure candidate reminders on locked records. The private-image scorer
// finishes before this test loads any world poses, names or landmarks.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { Replay } from '../src/day/tape.ts'
import { distance, angle } from '../src/core/plan.ts'

const sources = process.argv.slice(2)
assert.ok(sources.length, 'Pass a saved directory with original private observations')
for (const folder of sources) {
  const data = JSON.parse(
    execFileSync('.venv/bin/python', ['-B', '-m', 'tests.scene_replay', '--measure', folder], {
      encoding: 'utf8',
    }),
  )
  const replay = new Replay(JSON.parse(await readFile(folder + '/day.json', 'utf8')))
  const offsets = []
  for (const { seat, then, now } of data.cues) {
    assert.ok(then < now)
    const a = replay.at(then).people[seat]
    const b = replay.at(now).people[seat]
    offsets.push({
      metres: +distance(a, b).toFixed(2),
      horizontalDegrees: Math.round(
        (Math.abs(angle(a.yaw + a.gaze.yaw - b.yaw - b.gaze.yaw)) * 180) / Math.PI,
      ),
    })
  }
  console.log({
    folder,
    openings: data.openings,
    cues: offsets.length,
    offsets,
    meanMs: data.meanMs,
    maxMs: data.maxMs,
  })
}
