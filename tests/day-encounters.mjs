// Two passes, one person. Change the first visible colour only. Compare
// every pixel, local target, heard phrase, action and exposure time from
// the observer's side before revealing anything about the other actor.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import residents from './fixtures/workers.json' with { type: 'json' }
import room from './fixtures/low.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ residents, room }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const green = 0x27bf7a,
        purple = 0x9058cf
      residents[0].knownPlaces = []
      residents[0].familiar = [1]
      function encounter(colour, hidden, speaking) {
        const place = structuredClone(room)
        place.room.items = []
        place.room.tables = []
        place.stations[0].gaze.pitch = 0.047
        Object.assign(place.stations[1], {
          x: 0.74,
          z: 2.68,
          yaw: Math.atan2(-0.74, 0.45 - 2.68),
          gaze: { yaw: 0, pitch: 0.051 },
          fabric: colour,
        })
        if (hidden)
          place.room.panels = [{ x: 0, z: 1.72, y: 0, depth: 0.03, width: 5, height: 2.4, loss: 1 }]
        const run = new Rounds(residents, 109, place)
        const w = run.world,
          s = w.state,
          [p, b] = s.people,
          observer = run.minds[0]
        const poses = [],
          inputs = [],
          matches = [],
          encounters = [],
          pauses = [],
          resumes = [],
          gestures = []
        run.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, body, sector) {
            const image = eyes.read(s, body, s.tick)
            const point = eyes.projections.orient(body.id, s.tick, s.tick, sector)
            if (body === p) inputs.push([s.tick, sector, image, point])
            return point
          },
        })
        const approach = { action: 'walk', to: { x: 0, z: 1.24 } }
        w.enqueue(p.id, approach)
        const session = new Practice(run)
        session.guide(1)
        let meeting = false,
          paused = false,
          nodding = false
        for (let t = 0; t <= 1300; t++) {
          if (
            t === 54 &&
            speaking &&
            !session.use({
              action: 'speak',
              speech: { text: 'The morning is cool.', volume: 'normal' },
            })
          )
            throw Error('speech')
          if (t === 245 || t === 851 || t === 981) {
            w.cancel(p.id)
            const look = { action: 'look', gaze: { yaw: 0, pitch: 0.047 } }
            if (t === 245)
              w.enqueue(
                p.id,
                { action: 'walk', to: { x: 0, z: 0 } },
                { action: 'turn', yaw: Math.PI },
                look,
                { action: 'wait', ticks: 900 },
              )
            if (t === 851) {
              b.fabric = green
              if (hidden) s.panels[0].open = true
              eyes.arrange(s)
              eyes.projections.enableSpeechMotion([p.id, b.id])
              eyes.projections.enableEncounters([[p.id, observer.encounters]])
              w.enqueue(p.id, { action: 'turn', yaw: 0 }, look, { action: 'wait', ticks: 200 })
            }
            if (t === 981) w.enqueue(p.id, approach)
            session.log.input()
          }
          if (observer.greeting.active && !meeting) encounters.push(t)
          if (p.paused?.reason === 'greeting' && !paused) pauses.push(t)
          if (p.paused?.reason !== 'greeting' && paused) resumes.push(t)
          if (p.head && !nodding) gestures.push(t)
          meeting = observer.greeting.active
          paused = p.paused?.reason === 'greeting'
          nodding = !!p.head
          const cue = observer.encounters.recent(t)
          if (cue && matches.at(-1)?.tick !== cue.tick) matches.push(cue)
          poses.push(JSON.stringify(p))
          if (t < 1300) session.step()
        }
        const tape = session.log.export(residents, place)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let i = poses.length - 1; i >= 0; i -= 3)
          if (JSON.stringify(replay.at(i).people[0]) !== poses[i]) throw Error('seek ' + i)
        const trace = JSON.stringify([inputs, poses, observer.heard, matches])
        return {
          trace,
          summary: {
            hidden,
            speaking,
            same: colour === green,
            encounters,
            pauses,
            resumes,
            gestures,
            matches,
            samples: inputs.length,
            words: observer.heard.map((h) => h.words),
            z: p.z,
          },
        }
      }
      const rows = []
      for (const hidden of [false, true])
        for (const speaking of [false, true]) {
          const a = encounter(green, hidden, speaking),
            b = encounter(purple, hidden, speaking)
          rows.push({ sameTrace: a.trace === b.trace, a: a.summary, b: b.summary })
        }
      return rows
    },
    { residents, room },
  )
  for (const { a, b, sameTrace } of rows) {
    console.log(JSON.stringify([a, b]))
    assert.equal(sameTrace, a.hidden)
    assert.deepEqual(a.words, b.words)
    assert.equal(a.words.join(' '), a.speaking ? 'The morning is cool.' : '')
    for (const m of [a, b]) {
      assert.equal(m.z, 1.24)
      assert(m.encounters.at(-1) > 980)
      assert.equal(m.encounters.length, m.hidden ? 1 : 2)
    }
    assert.deepEqual(b.matches, [])
    assert.equal(a.matches.length, a.hidden ? 0 : 1)
    if (!a.hidden) {
      assert.equal(a.matches[0].voice, a.speaking)
      assert(a.matches[0].earlier < 220 && a.matches[0].tick >= 981)
      if (a.speaking) assert(a.resumes.at(-1) > b.resumes.at(-1))
      else {
        assert.equal(a.pauses.length, 1)
        assert.equal(b.pauses.length, 2)
      }
    }
  }
})
