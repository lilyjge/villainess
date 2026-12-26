// Only an approaching observer moves. Turn the other person or
// put a screen in between without changing the walker’s route.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import residents from './fixtures/workers.json' with { type: 'json' }
import room from './fixtures/low.json' with { type: 'json' }

await visualWorker(async (page) => {
  const results = await page.evaluate(
    async ({ residents, room }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      residents[0].knownPlaces = []
      function scene(sign, mode) {
        const test = structuredClone(room)
        test.room.items = []
        test.room.tables = []
        test.stations[0].gaze.pitch = 0.047
        const x = sign * 0.74,
          z = mode === 'voice' ? 2.27 : 2.68
        Object.assign(test.stations[1], {
          x,
          z,
          yaw:
            Math.atan2(-x, 0.45 - z) +
            (mode === 'profile' ? Math.PI / 2 : mode === 'back' ? Math.PI : 0),
          gaze: { yaw: 0, pitch: 0.051 },
        })
        const screen = { x: 0, z: 1.72, y: 0, depth: 0.03, width: 5, height: 2.4, loss: 60 }
        if (mode === 'screen') test.room.panels.push(screen)
        const r = new Rounds(residents, 109, test)
        const w = r.world,
          s = w.state,
          [p, b] = s.people,
          watcher = r.minds[0]
        const history = []
        r.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, p, sector) {
            const image = eyes.read(s, p, s.tick)
            const mark = eyes.projections.orient(p.id, s.tick, s.tick, sector)
            if (p.id === s.people[0].id) history.push([s.tick, sector, image.png, mark])
            return mark
          },
        })
        w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 1.24 } })
        if (mode === 'directed') w.fixate(p.id, { yaw: 0, pitch: 0.09 }, 150)
        const practice = new Practice(r)
        practice.guide(1)
        if (mode === 'moving') w.enqueue(b.id, { action: 'walk', to: { x, z: 0.85 } })
        const poses = []
        let met, pause, resume, gesture, arrive, heard, turned
        for (let t = 0; t <= 360; t++) {
          if (p.paused?.reason === 'greeting') pause ??= t
          else if (pause) resume ??= t
          if (watcher.greeting.active) met ??= t
          if (watcher.response.active) heard ??= t
          if (p.head) gesture ??= t
          if (p.last === 'arrive') arrive ??= t
          if (pause && t === pause + 2) {
            if (mode === 'lost') {
              s.panels.push(screen)
              practice.log.input()
              eyes.arrange(s)
              eyes.projections.enableSpeechMotion([p.id, b.id])
            } else if (mode === 'switch') practice.guide(0)
          }
          if (
            mode === 'voice' &&
            t === pause + 3 &&
            !practice.use({
              action: 'speak',
              speech: { text: 'Hello, are you there?', volume: 'normal' },
            })
          )
            throw Error('missing speech')
          if (t === 55) turned = p.gaze.yaw
          if (t % 2 === 0) poses.push(JSON.stringify(p))
          if (t < 360) practice.step()
        }
        const tape = practice.log.export(residents, test)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let i = poses.length - 1; i >= 0; i--)
          if (JSON.stringify(replay.at(i * 2).people[0]) !== poses[i])
            throw Error('seek ' + mode + ' ' + i * 2)
        return {
          trace: JSON.stringify([history, poses]),
          result: {
            sign,
            mode,
            met,
            pause,
            resume,
            gesture,
            arrive,
            heard,
            pauses: w.events.filter((e) => e.actor === p.id && e.kind === 'pause').length,
            turned: +turned.toFixed(2),
            z: +p.z.toFixed(2),
          },
        }
      }
      const rows = []
      for (const mode of [
        'facing',
        'profile',
        'back',
        'screen',
        'lost',
        'directed',
        'switch',
        'moving',
        'voice',
      ]) {
        const a = scene(-1, mode),
          b = scene(1, mode)
        rows.push({ mode, same: a.trace === b.trace, a: a.result, b: b.result })
      }
      return rows
    },
    { residents, room },
  )
  console.table(results.flatMap((t) => [t.a, t.b]))
  for (const { mode, same, a, b } of results) {
    if (mode === 'screen') assert.ok(same)
    for (const pair of [a, b]) {
      if (mode === 'voice') {
        assert.equal(pair.pauses, 1)
        assert.ok(pair.pause < pair.heard && pair.heard < pair.resume && pair.resume < pair.arrive)
      } else if (mode === 'facing') {
        assert.ok(pair.pause > 0 && pair.gesture > pair.pause && pair.gesture < pair.resume)
        assert.ok(pair.resume < pair.arrive && pair.turned * pair.sign > 0.19)
      } else if (mode === 'lost' || mode === 'switch') {
        assert.ok(pair.pause > 0 && pair.resume - pair.pause < 32)
        assert.equal(pair.gesture, undefined)
      } else {
        assert.equal(pair.pause, undefined)
        if (mode !== 'moving') assert.equal(pair.met, undefined)
      }
      if (mode !== 'switch') assert.equal(pair.z, 1.24)
    }
  }
})
