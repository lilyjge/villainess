// A demonstration may use a fixture to choose the operator's original taps.
// Subsequent attempts have only the saved sample, current sight and places.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { visualWorker } from '../scripts/visual-worker.mjs'
import residents from '../src/day/qing.json' with { type: 'json' }
import paper from './fixtures/lettering.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

const out = process.argv[2]
await visualWorker(async (page) => {
  const data = await page.evaluate(
    async ({ residents, paper, workers, save }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { profiles } = await import('/src/content/setting.ts')
      const { busy } = await import('/src/agent/repeat.ts')
      const model = (await loadModel('/models/consort-day.glb')).scene
      const eyes = new Eyes(model),
        display = new Eyes(model)
      const teach = (people, seat, setting) => {
        const run = new Rounds(people, 109, setting)
        run.observe(eyes)
        const s = run.world.state,
          p = s.people[seat]
        display.arrange(s)
        const op = new Practice(run)
        op.guide(seat)
        if (!op.demonstrate()) throw Error('Cannot start')
        const wait = (n) => {
          while (n-- > 0) op.step()
        }
        const issue = (ok) => {
          if (!ok) throw Error(op.status)
          const start = s.tick
          while (busy(p) && s.tick - start < 1600) op.step()
          wait(30)
          if (!op.canTry || op.example.ended)
            throw Error([op.status, op.example.ended, s.tick, p.x, p.z, p.yaw].join(' '))
        }
        wait(30)
        const tap = (t, q) => {
          display.present(s, p, 3)
          const u = v(q.x, q.y, q.z).project(display.camera)
          issue(op.point(display, [0.5 + u.x / 2, 0.5 - u.y / 2], t))
        }
        return {
          s,
          tap,
          issue: (cmd) => issue(op.use(cmd)),
          save: () => {
            const cast = structuredClone(people)
            cast[seat].lesson = op.example.steps
            return profiles(JSON.parse(JSON.stringify(cast)))
          },
        }
      }
      const tests = [],
        tapes = {},
        hidden = []
      const original = eyes.study.bind(eyes)
      const tryAgain = (name, cast, seat, setting, offset = 0, control = 0) => {
        const run = new Rounds(cast, 109, setting)
        const { world } = run,
          s = world.state,
          p = s.people[seat],
          m = run.minds[seat]
        const inputs = []
        eyes.study = (state, body, shown, cb) =>
          original(state, body, shown, (field, depth) => {
            if (shown || body !== p || field.tick !== s.tick)
              throw Error('Borrowed or stale picture')
            inputs.push({
              tick: state.tick,
              rgb: field.rgb,
              depth: field.depth,
              view: field.inverse.toArray(),
            })
            return cb(field, depth)
          })
        if (offset) s.items[0].location.at.x += offset
        run.observe(eyes)
        const op = new Practice(run),
          poses = [],
          events = [],
          seen = new Set()
        let result,
          after = 0
        while (s.tick < 1800) {
          if (control && s.tick === control) {
            op.guide(seat)
            poses[s.tick] = JSON.stringify(s)
          }
          op.step()
          poses[s.tick] = JSON.stringify(s)
          for (let j = world.events.length - 1; j >= 0 && world.events[j].tick === s.tick; j--) {
            const e = world.events[j]
            if (
              e.actor === p.id &&
              ['transfer', 'start', 'fail', 'mark', 'voice', 'impact', 'touch'].includes(e.kind)
            ) {
              if ((e.kind === 'mark' && !e.first) || (e.kind === 'touch' && seen.has(e.touch.site)))
                continue
              if (e.kind === 'touch') seen.add(e.touch.site)
              events.push(e)
            }
          }
          if (m.repeat.result) {
            result = m.repeat.result
            if (++after > 90) break
          }
        }
        const tape = op.log.export(cast, setting)
        const replay = new Replay(tape)
        for (let t = 1; t <= s.tick; t++)
          if (JSON.stringify(replay.at(t)) !== poses[t]) throw Error(name + ' seek ' + t)
        if (save) tapes[name] = tape
        const first = s.items[0],
          starts = events.filter((e) => e.kind === 'start').map((e) => [e.tick, e.command])
        const record = {
          name,
          ticks: s.tick,
          result,
          looks: inputs.map((i) => i.tick),
          starts,
          transfers: events.filter((e) => e.kind === 'transfer').map((e) => e.tick),
          lines: events.filter((e) => e.kind === 'voice').map((e) => [e.tick, e.voice.text]),
          marks: first.marks?.length,
          end: first.location,
          firstAction: starts.find(([, cmd]) => cmd.at),
        }
        if (name.startsWith('hidden'))
          hidden.push({
            inputs,
            events,
            requests: cast[seat].lesson,
            poses: poses.map((s) => JSON.stringify(JSON.parse(s).people[seat])),
          })
        tests.push(record)
      }
      const delivery = teach(residents, 1)
      const fan = delivery.s.items[0]
      delivery.tap(
        { action: 'reach', hand: 'right' },
        { ...fan.location.at, y: fan.location.at.y + fan.height },
      )
      delivery.issue({ action: 'walk', place: 'Chamber desk' })
      delivery.tap({ action: 'place', hand: 'right' }, { x: -4.75, y: 1.015, z: 2.02 })
      const shown = delivery.save()
      tryAgain('carry', shown, 1)
      tryAgain('shift', shown, 1, undefined, -0.11)
      tryAgain('interrupt', shown, 1, undefined, 0, 252)
      const writing = teach(workers.slice(0, 1), 0, paper),
        sheet = writing.s.items[0]
      writing.tap(
        { action: 'write', text: '文', size: 0.027, hand: 'right' },
        { ...sheet.location.at, y: sheet.location.at.y + sheet.height },
      )
      tryAgain('ink', writing.save(), 0, paper)
      const board = structuredClone(paper)
      board.stations[0].z += 0.1
      board.places.Bench.z += 0.1
      const point = teach(workers.slice(0, 1), 0, board)
      point.issue({ action: 'speak', speech: { text: 'Here.', volume: 'normal' } })
      point.tap(
        { action: 'point', hand: 'left' },
        { ...sheet.location.at, y: sheet.location.at.y + sheet.height },
      )
      point.issue({ action: 'bow' })
      for (const hide of [false, true])
        for (const swap of [false, true]) {
          const layout = structuredClone(board)
          if (hide)
            layout.room.panels.push({
              x: 13,
              z: -10.07,
              width: 1.8,
              height: 1.94,
              depth: 0.02,
              y: 0,
              loss: 31,
            })
          if (swap) layout.room.items[0].color = 0xba328b
          tryAgain((hide ? 'hidden' : 'open') + Number(swap), point.save(), 0, layout)
        }
      const [a, b] = hidden
      // All visual inputs, times, own body states, requested motor acts,
      // and the entire resulting event sequence are equal behind a screen.
      for (const [i, f] of a.inputs.entries()) {
        const other = b.inputs[i]
        for (const key of ['rgb', 'depth', 'view'])
          if (!other || !f[key].every((n, j) => n === other[key][j]))
            throw Error('Hidden ' + key + ' changed')
      }
      for (const r of hidden) r.inputs = r.inputs.map((i) => i.tick)
      if (JSON.stringify(a) !== JSON.stringify(b)) throw Error('Hidden input changed')
      return { tests, tapes }
    },
    { residents, paper, workers, save: !!out },
  )
  for (const test of data.tests)
    console.log(
      test.name,
      test.ticks,
      test.result,
      test.looks,
      test.transfers,
      test.lines,
      test.end,
      test.starts.filter(([, cmd]) => cmd.at),
    )
  const [carry, shift, interrupted, ink, open, changed, ha, hb] = data.tests
  for (const r of [carry, shift]) {
    assert.equal(r.transfers.length, 2)
    assert.ok(Math.hypot(r.end.at.x + 4.75, r.end.at.z - 2.02) < 0.025)
  }
  assert.ok(carry.firstAction[1].at.x - shift.firstAction[1].at.x > 0.07)
  assert.equal(interrupted.transfers.length, 1)
  assert.ok(interrupted.end.owner)
  assert.equal(ink.marks, 1)
  assert.match(open.result.text, /Finished/)
  assert.ok(open.starts.some(([, s]) => s.action === 'bow'))
  for (const r of [changed, ha, hb]) {
    assert.equal(r.looks.length, 3)
    assert.deepEqual(r.lines, open.lines)
    assert.match(r.result.text, /visual cue/)
    assert.ok(!r.starts.some(([, s]) => s.action === 'bow' || s.action === 'point'))
  }
  if (out)
    for (const [name, tape] of Object.entries(data.tapes)) {
      await mkdir(join(out, name), { recursive: true })
      await writeFile(join(out, name, 'day.json'), JSON.stringify(tape))
    }
})
