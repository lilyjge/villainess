// Two independent observers. Change the person in view while holding
// speech fixed, then repeat through a visible, acoustically light screen.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import room from './fixtures/low.json' with { type: 'json' }
import cast from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ room, cast }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function trial(sign, hidden, mode) {
        const test = structuredClone(room)
        const residents = structuredClone(cast)
        residents[0].knownPlaces = []
        if (mode !== 'none')
          residents[0].localSpeech = { greet: ['Good morning.'], acknowledge: ['嗯。'] }
        if (mode === 'pair') residents[1].localSpeech = { acknowledge: ['早。'] }
        test.room.items = []
        test.room.tables = []
        test.stations[0].gaze.pitch = 0.047
        const walking = ['pass', 'pair', 'none', 'control'].includes(mode)
        const x = sign * 0.74,
          z = walking ? 2.68 : 1.66
        Object.assign(test.stations[1], {
          x,
          z,
          yaw: Math.atan2(-x, (walking ? 0.45 : 0) - z),
          gaze: { yaw: 0, pitch: 0.051 },
        })
        if (hidden)
          test.room.panels.push({
            x: 0,
            z: walking ? 1.72 : 0.85,
            y: 0,
            depth: 0.03,
            width: 5,
            height: 2.55,
            loss: 1,
          })
        const run = new Rounds(residents, 109, test)
        const w = run.world,
          s = w.state,
          [p, b] = s.people
        const inputs = [],
          poses = [],
          options = []
        run.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, body, sector) {
            const image = eyes.read(s, body, s.tick)
            const mark = eyes.projections.orient(body.id, s.tick, s.tick, sector)
            if (body === p) inputs.push([s.tick, sector, image, mark])
            return mark
          },
        })
        w.enqueue(
          p.id,
          walking ? { action: 'walk', to: { x: 0, z: 1.24 } } : { action: 'wait', ticks: 400 },
        )
        const session = new Practice(run)
        if (mode === 'pair') {
          w.enqueue(b.id, { action: 'wait', ticks: 410 })
          session.log.input()
        } else session.guide(1)
        const text = mode === 'long' ? '早上好。你今天还好吗？' : 'Hello, are you there?'
        for (let t = 0; t <= 390; t++) {
          if (
            !walking &&
            t === 7 &&
            !session.use({ action: 'speak', speech: { volume: 'normal', text } })
          )
            throw Error('voice')
          if (mode === 'control' && p.paused && session.seat !== 0) session.guide(0)
          poses.push(JSON.stringify(s.people))
          options.push([
            JSON.stringify(p),
            run.minds[0].response.active,
            run.minds[0].greeting.active,
          ])
          if (t < 390) session.step()
        }
        const tape = session.log.export(residents, test)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let t = 390; t >= 0; t--)
          if (JSON.stringify(replay.at(t).people) !== poses[t])
            throw Error('seek ' + mode + ' ' + t)
        const words = tape.turns.filter((t) => !t.seat && t.speech)
        const own = w.events.filter((e) => e.actor === p.id && e.kind === 'voice')
        if (
          words.length !== own.length ||
          words.some((t, i) => t.speech.text !== own[i].voice.text || t.tick !== own[i].tick)
        )
          throw Error('caption onset')
        return {
          trace: JSON.stringify([inputs, options, run.minds[0].heard, words]),
          result: {
            mode,
            hidden,
            sign,
            words: words.map((t) => t.speech.text),
            onset: words[0]?.tick,
            heard: run.minds[0].heard.at(-1)?.tick,
            received: run.minds[1].heard.flatMap((x) => x.words.split(/\s+/u)),
            spokeUntil: b.speechUntil,
            other: tape.turns.filter((t) => t.seat === 1 && t.speech).map((t) => t.speech.text),
            inputs: inputs.length,
            z: p.z,
          },
        }
      }
      const rows = []
      for (const mode of ['pass', 'pair', 'reply', 'long', 'none', 'control']) {
        for (const hidden of [false, true]) {
          const a = trial(1, hidden, mode),
            b = trial(-1, hidden, mode)
          if (hidden && a.trace !== b.trace) throw Error('changed side leaked ' + mode)
          rows.push(a.result, b.result)
        }
      }
      return rows
    },
    { room, cast },
  )
  console.table(rows)
  for (const r of rows) {
    const expected =
      r.hidden || ['none', 'control'].includes(r.mode)
        ? []
        : [['pass', 'pair'].includes(r.mode) ? 'Good morning.' : '嗯。']
    assert.deepEqual(r.words, expected)
    assert.deepEqual(
      r.received,
      expected.flatMap((line) => line.split(/\s+/u)),
    )
    if (r.mode === 'pass') assert.ok(r.z > 1.1)
    if (r.mode === 'pair') assert.deepEqual(r.other, r.hidden ? [] : ['早。'])
    if (r.words.length && ['long', 'reply'].includes(r.mode))
      assert.ok(r.onset - r.spokeUntil >= 21)
  }
})
