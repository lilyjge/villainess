// Compare visual causes at fixed, recorded decision times. An omitted
// alert can change a later choice in a new run. Do not treat these counts
// as a prediction of live calls, behaviour or billable usage.
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'

const visual = (t) => t === 'change' || t === 'reveal'
await visualWorker(async (page) => {
  for (const dir of process.argv.slice(2)) {
    const file = new DatabaseSync(dir + '/run.sqlite3', { readOnly: true })
    const turns = []
    for (const { job, packet } of file
      .prepare(
        "SELECT job,packet FROM decisions WHERE trial='day' AND job LIKE 'seat-%-call-0' ORDER BY rowid",
      )
      .iterate()) {
      const { tick, triggers } = JSON.parse(packet)
      turns.push({ tick, triggers, seat: Number(job.split('-')[1]) })
    }
    file.close()
    const { effects, moments } = JSON.parse(await readFile(dir + '/archives/day.json', 'utf8'))
    const counts = await page.evaluate(
      async ({ frames, events }) => {
        const { Eyes } = await import('/src/perception/eyes.ts')
        const { Sensors } = await import('/src/perception/sensors.ts')
        const { Watch } = await import('/src/perception/watch.ts')
        const { loadModel } = await import('/src/motion/rig.ts')
        const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
        eyes.encoding = 'rgb'
        const start = frames[0]
        eyes.arrange(start)
        const watch = start.people.map((p) => {
          const sensors = new Sensors(eyes.read)
          const initial = sensors.sample(start, p, [])
          const opening = initial.find((e) => e.sense === 'sight')
          const self = initial.find((e) => e.sense === 'body')
          const monitor = (predict) =>
            new Watch(self, opening, (a, b, near) =>
              eyes.projections.change(p.id, a, b, near, false, predict),
            )
          return { sensors, before: monitor(false), after: monitor(true), alerts: [] }
        })
        let cursor = 0
        for (const state of frames.slice(1)) {
          const from = cursor
          while (cursor < events.length && events[cursor].tick <= state.tick) cursor++
          const moves = events.slice(from, cursor)
          for (const [seat, p] of state.people.entries()) {
            const { sensors, before, after, alerts } = watch[seat]
            const observations = sensors.sample(state, p, moves)
            const changed = (selector) =>
              selector
                .update({ observations })
                ?.triggers.some((t) => t === 'change' || t === 'reveal') ?? false
            const a = changed(before),
              b = changed(after)
            if (a || b) alerts.push({ tick: state.tick, a, b })
          }
        }
        return watch.map((w) => w.alerts)
      },
      {
        frames: moments.map((m) => m.state),
        events: effects.filter((e) => e.kind === 'move' || e.kind === 'gaze'),
      },
    )
    const prior = [],
      report = {
        turns: turns.length,
        observed: 0,
        reproduced: 0,
        after: 0,
        sole: 0,
        soleAfter: 0,
        added: 0,
      }
    for (const { seat, tick, triggers } of turns) {
      const events = counts[seat].filter((e) => e.tick > (prior[seat] ?? -1) && e.tick <= tick)
      const original = triggers.some(visual),
        a = events.some((e) => e.a),
        b = events.some((e) => e.b)
      if (original) report.observed++
      if (a === original) report.reproduced++
      if (b) report.after++
      if (b && !a) report.added++
      if (triggers.every(visual)) {
        report.sole++
        if (b) report.soleAfter++
      }
      prior[seat] = tick
    }
    console.log(dir, report)
    assert.ok(report.turns > 0)
    assert.equal(report.reproduced, report.turns)
  }
})
