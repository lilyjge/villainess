// A silent movement, its immediate surroundings and the observer's own
// poses and camera are sufficient. The routine receives no gesture event.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import fixture from './fixtures/low.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ fixture, residents }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const out = []
      for (const mode of [
        'nod',
        'shake',
        'smile',
        'none',
        'behind',
        'screen',
        'lost',
        'switch',
        'late',
      ]) {
        for (const sign of [-1, 1]) {
          const test = structuredClone(fixture)
          test.room.items = []
          test.room.tables = []
          test.stations[0].gaze.pitch = 0.03
          const x = sign * 0.58,
            z = 1.66
          Object.assign(test.stations[1], {
            x,
            z,
            yaw: Math.atan2(-x, -z) + (mode === 'behind' ? Math.PI : 0),
            gaze: { yaw: 0, pitch: 0.05 },
          })
          const panel = { x: 0, z: 0.85, y: 0, depth: 0.03, width: 4, height: 2.55, loss: 60 }
          if (mode === 'screen') test.room.panels.push(panel)
          const rounds = new Rounds(residents, 109, test)
          const { world: w, minds } = rounds,
            s = w.state,
            [a, b] = s.people
          const practice = new Practice(rounds)
          rounds.observe(eyes)
          w.enqueue(a.id, { action: 'wait', ticks: 330 })
          practice.guide(1)
          const poses = []
          let at, fix, direction, gesture, pattern, last
          for (let t = 0; t <= 215; t++) {
            if (t === (mode === 'late' ? 87 : 30) && mode !== 'none') {
              const action = ['shake', 'smile'].includes(mode) ? mode : 'nod'
              if (!practice.use({ action })) throw Error('could not try ' + action)
            }
            if (mode === 'lost' && at && t === at + 2) {
              s.panels.push(panel)
              practice.log.input()
              eyes.arrange(s)
              eyes.projections.enableSpeechMotion([a.id, b.id])
            }
            if (mode === 'switch' && at && t === at + 2) practice.guide(0)
            if (t % 2 === 0) poses.push(JSON.stringify(a))
            const cue = minds[0].silent.recent(t)
            if (cue && !at) {
              at = t
              pattern = cue.pattern
            }
            if (a.fixation && !fix) fix = t
            if (at && t === at + 10) direction = +a.gaze.yaw.toFixed(2)
            if (a.head && !gesture) gesture = t
            if (a.head) last = t
            if (t < 215) practice.step()
          }
          const tape = practice.log.export(residents, test)
          const replay = new Replay(JSON.parse(JSON.stringify(tape)))
          for (let i = poses.length - 1; i >= 0; i--)
            if (JSON.stringify(replay.at(2 * i).people[0]) !== poses[i])
              throw Error('pose ' + mode + ' ' + i)
          out.push({ mode, sign, pattern, at, fix, direction, gesture, last })
        }
      }
      return out
    },
    { fixture, residents },
  )
  console.table(rows)
  assert.equal(rows.length, 18)
  for (const r of rows) {
    if (['smile', 'none', 'behind', 'screen'].includes(r.mode)) {
      assert.equal(r.at, undefined)
      assert.equal(r.fix, undefined)
    } else {
      assert.ok(r.at && r.at > 45 && r.at === r.fix)
      assert.equal(r.pattern, r.mode === 'shake' ? 'side to side' : 'down and back')
      assert.ok(r.sign * r.direction > 0.19)
    }
    if (['nod', 'late'].includes(r.mode)) {
      assert.ok(r.gesture > r.at + 10 && r.gesture < r.at + 22 && r.last - r.gesture > 22)
    } else assert.equal(r.gesture, undefined)
  }
})
