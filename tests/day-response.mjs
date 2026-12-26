// Private cameras and timed speech in the playable, no-call routine.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/low.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const result = await page.evaluate(
    async ({ setting, residents }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function run(sign, mode, language = 'en') {
        const test = structuredClone(setting)
        test.room.items = []
        test.room.tables = []
        test.stations[0].gaze.pitch = 0.04
        const walking = mode === 'walking'
        const x = 0.74 * sign,
          z = walking ? 2.57 : 1.66
        Object.assign(test.stations[1], {
          x,
          z,
          yaw: Math.atan2(-x, -z),
          gaze: { yaw: 0, pitch: 0.05 },
        })
        if (mode === 'screen' || mode === 'silent' || mode === 'lost')
          test.room.panels.push({
            x: 0,
            z: 0.85,
            y: 0,
            depth: 0.03,
            width: 4,
            height: 2.55,
            ...(mode === 'lost' ? { open: true } : {}),
            loss: mode === 'silent' ? 60 : 1,
          })
        const rounds = new Rounds(residents, 109, test)
        const sight = [],
          poses = [],
          gaze = [],
          paused = [],
          heard = []
        const { world } = rounds,
          s = world.state,
          p = s.people[0]
        rounds.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, p, sector) {
            if (mode === 'real') return eyes.listen(s, p, sector)
            const view = eyes.read(s, p, s.tick)
            const patch = eyes.projections.orient(p.id, s.tick, s.tick, sector)
            sight.push([s.tick, sector, view, patch])
            return patch
          },
        })
        world.enqueue(
          p.id,
          walking ? { action: 'walk', to: { x: 0, z: 3.2 } } : { action: 'wait', ticks: 400 },
        )
        const practice = new Practice(rounds)
        practice.guide(1)
        const voice = {
          text: language === 'en' ? 'Hello, are you there?' : '你好，有空吗？',
          volume: 'normal',
        }
        for (let t = 0; t <= 320; t++) {
          if (t === 7 && !practice.use({ action: 'speak', speech: voice })) throw Error('speech')
          if (t === 48 && mode === 'lost') {
            s.panels[0].open = false
            practice.log.input()
          }
          if (t === 81 && mode === 'handover') practice.guide(0)
          if (t % 5 === 0) poses.push(JSON.stringify(p))
          if (p.paused) paused.push(t)
          gaze.push(p.gaze.yaw)
          if (t < 320) practice.step()
        }
        for (const a of rounds.minds[0].heard) heard.push(a)
        const events = world.events.filter((e) => e.actor === p.id)
        const times = (k) => events.filter((e) => e.kind === k).map((e) => e.tick)
        const tape = practice.log.export(residents, test)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let i = 0; i < poses.length; i++)
          if (JSON.stringify(replay.at(5 * i).people[0]) !== poses[i])
            throw Error('seek ' + mode + ' ' + 5 * i)
        const peak = gaze.reduce((a, b) => (Math.abs(a) > Math.abs(b) ? a : b), 0)
        const trace = JSON.stringify([heard, sight, poses])
        return {
          trace,
          info: {
            mode,
            sign,
            language,
            hearing: heard.map((l) => l.words),
            samples: sight.filter(([, sector]) => sector.heard !== undefined).length,
            scans: sight.filter(([, sector]) => sector.heard === undefined).map(([t]) => t),
            pause: times('pause'),
            resume: times('resume'),
            nod: times('gesture'),
            count: paused.length,
            peak,
            end: p.z,
            still: !!p.paused,
          },
        }
      }
      const cases = []
      for (const mode of ['screen', 'silent', 'clear', 'walking', 'real', 'handover', 'lost']) {
        const a = run(1, mode),
          b = run(-1, mode)
        cases.push({ a: a.info, b: b.info, same: a.trace === b.trace })
      }
      cases.push({ a: run(1, 'clear', 'zh').info, b: run(-1, 'clear', 'zh').info })
      return cases
    },
    { setting, residents },
  )
  for (const v of result) console.log(JSON.stringify(v))
  for (const { a, b, same } of result) {
    const hidden = ['screen', 'silent'].includes(a.mode)
    if (same !== undefined) assert.equal(same, hidden)
    for (const t of [a, b]) {
      assert.equal(t.still, false)
      if (hidden) {
        assert.equal(t.hearing.length === 0, t.mode === 'silent')
        assert.equal(t.samples === 0, t.mode === 'silent')
        // Stationary visual sampling continues independently of speech.
        if (t.mode === 'silent')
          assert.deepEqual(
            t.scans,
            Array.from({ length: 16 }, (_, i) => 9 + 20 * i),
          )
        assert.deepEqual([t.pause, t.nod, t.resume], [[], [], []])
      } else {
        assert.ok(t.peak * t.sign > 0.22)
        assert.equal(t.pause.length, 1)
        if (t.mode === 'handover') {
          assert.deepEqual(t.resume, [])
          continue
        }
        if (t.mode === 'lost') {
          assert.ok(t.resume.length === 1 && t.count <= 32)
          assert.deepEqual(t.nod, [])
          continue
        }
        assert.equal(t.nod.length, 1)
        assert.equal(t.resume.length, 1)
        assert.ok(t.nod[0] > t.pause[0] && t.nod[0] < t.resume[0])
        if (t.mode === 'walking') assert.ok(t.end > 2.75)
      }
    }
  }
})
