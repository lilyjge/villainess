// Exercise the interactive routines with their actual private cameras.
// The observer below only takes measurements. No hosted decisions.
import { parseArgs } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { cast } from '../src/day/room.ts'
import qing from '../src/day/qing.json' with { type: 'json' }

const { values } = parseArgs({
  options: {
    seconds: { type: 'string', default: '90' },
    seed: { type: 'string', default: '109' },
    qing: { type: 'boolean' },
    cast: { type: 'string' },
    independent: { type: 'boolean' },
    out: { type: 'string' },
  },
})
const seconds = Number(values.seconds),
  seed = Number(values.seed)
assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff)
assert.ok(Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 600)
if (values.out) await mkdir(values.out, { recursive: true })
const residents = values.cast
  ? JSON.parse(await readFile(values.cast, 'utf8'))
  : values.qing
    ? qing
    : cast
await visualWorker(async (page) => {
  const { metrics, contacts, pauses, summary, json } = await page.evaluate(
    async ({ cast, seconds, seed, save }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { hz } = await import('/src/core/gait.ts')
      const { audience } = await import('/src/day/audience.ts')
      const { entries } = await import('/src/day/journal.ts')
      const { angle, distance, clearance } = await import('/src/core/plan.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const run = new Rounds(cast, seed),
        world = run.world
      const { people } = world.state
      let pictures = 0,
        reflexes = 0,
        depthOnly = 0
      const seen = new Map()
      run.observe({
        arrange: (s) => eyes.arrange(s),
        projections: eyes.projections,
        peripheral(s, p) {
          if (seen.get(p.id) !== s.tick) depthOnly++
          return eyes.peripheral(s, p)
        },
        listen(s, p, sector) {
          pictures++
          seen.set(p.id, s.tick)
          return eyes.listen(s, p, sector)
        },
      })
      const practice = new Practice(run)
      const metrics = people.map((p, seat) => ({
        seat,
        metres: 0,
        moving: 0,
        seated: 0,
        blocked: 0,
        closest: Infinity,
        walks: 0,
        company: 0,
        acknowledgments: 0,
        reminders: 0,
        greetings: 0,
        heard: 0,
        nods: 0,
        failures: 0,
      }))
      const walking = new Set()
      const previous = people.map((p) => ({
        x: p.x,
        z: p.z,
        meeting: false,
        listening: false,
        nod: false,
        pause: null,
      }))
      const samples = [],
        contacts = [],
        pauses = []
      for (let tick = 1; tick <= hz * seconds; tick++) {
        practice.step()
        for (const [i, p] of people.entries()) {
          if (p.brace && p.brace.age === -6) reflexes++
          const mark = previous[i],
            data = metrics[i],
            mind = run.minds[i]
          const d = distance(mark, p)
          if (d > 0.00001) data.moving++
          data.metres += d
          if (p.active?.blocked) data.blocked++
          if (p.support) data.seated++
          if (p.paused?.reason === 'company') data.company++
          if (mind.greeting.active && !mark.meeting) data.acknowledgments++
          if (mind.encounters.recent(tick)?.tick === tick - 1) data.reminders++
          if (mind.response.active && !mark.listening) data.heard++
          if (p.head && !mark.nod) data.nods++
          if (p.paused && !mark.pause) {
            if (p.paused.reason === 'greeting') data.greetings++
            mark.pause = { seat: i, why: p.paused.reason, tick, until: null }
            pauses.push(mark.pause)
          } else if (!p.paused && mark.pause) {
            mark.pause.until = tick
            mark.pause = null
          }
          Object.assign(mark, {
            x: p.x,
            z: p.z,
            meeting: mind.greeting.active,
            listening: mind.response.active,
            nod: !!p.head,
          })
          for (const person of people)
            if (person !== p) data.closest = Math.min(data.closest, distance(p, person))
          if (data.closest < 2 * clearance - 1e-6) throw Error('Overlap at ' + tick)
        }
        let first = world.events.length
        while (first && world.events[first - 1].tick === tick) first--
        for (let j = first; j < world.events.length; j++) {
          const e = world.events[j]
          const seat = people.findIndex((p) => p.id === e.actor)
          if (e.kind === 'start') {
            if (e.command.action === 'walk') walking.add(seat)
            else walking.delete(seat)
          }
          if (e.kind === 'finish' && walking.delete(seat)) metrics[seat].walks++
          if (e.kind === 'fail') metrics[seat].failures++
          if (e.kind === 'transfer') contacts.push({ tick, seat })
        }
        // Sample on a different clock from the eyes or saved boundaries.
        if (tick % 37 === 0 || tick === hz * seconds)
          samples.push([tick, JSON.stringify(world.state)])
      }
      const tape = practice.log.export(cast)
      const json = JSON.stringify(tape)
      const replay = new Replay(JSON.parse(json))
      for (const [tick, expected] of samples.reverse())
        if (JSON.stringify(replay.at(tick)) !== expected) throw Error('Mismatch at ' + tick)
      // A spectator's measurement only. No listener position or
      // audibility label is available to the speaker at decision time.
      const speech = { nearAhead: 0, wholeLineAudible: 0, recentRepeats: 0 }
      const previousLine = new Map()
      for (const line of entries(tape)) {
        if (line.kind === 'contact') continue
        const { words, tick, seat } = line
        const people = replay.at(tick).people
        const p = people[seat]
        const key = seat + ' ' + words
        if (tick - previousLine.get(key) < 90 * hz) speech.recentRepeats++
        previousLine.set(key, tick)
        if (
          people.some(
            (q) =>
              p !== q &&
              distance(p, q) < 3.5 &&
              Math.abs(angle(Math.atan2(q.x - p.x, q.z - p.z) - p.yaw - p.gaze.yaw)) < 0.75,
          )
        )
          speech.nearAhead++
        if (audience(tape, line)?.some((v) => v.sound === 'words')) speech.wholeLineAudible++
      }
      for (const data of metrics) {
        for (const key of ['moving', 'blocked', 'seated', 'company'])
          data[key] = +(data[key] / hz).toFixed(2)
        data.metres = +data.metres.toFixed(1)
        data.closest = +data.closest.toFixed(3)
      }
      return {
        metrics,
        contacts,
        pauses,
        summary: {
          seconds,
          seed,
          pictures,
          depthOnly,
          lines: tape.turns.length,
          speech,
          ticks: replay.end,
          reflexes,
          frames: tape.frames.length,
          matched: samples.length,
        },
        json: save ? json : null,
      }
    },
    {
      cast: values.independent ? residents.map(({ joinWalks, ...person }) => person) : residents,
      seconds,
      seed,
      save: !!values.out,
    },
  )
  console.table(metrics)
  console.log(JSON.stringify({ summary, contacts, pauses }))
  if (values.out) await writeFile(join(values.out, 'day.json'), json, { flag: 'wx', mode: 0o600 })
})
