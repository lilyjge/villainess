// The same footsteps reach a visitor on each side of a screen.
// Compare every local sample, action and seek. Never inspect the
// walker to supply the visitor's action target.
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
      residents[0].words = ['Over here.']
      function scene(side, mode) {
        const test = structuredClone(room)
        test.room.tables = []
        test.room.items = []
        test.stations[0].gaze.pitch = 0.045
        const x = 0.55 * side
        Object.assign(test.stations[1], { x, z: 2.9, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.045 } })
        const panel = { x: 0, z: 1.5, y: 0, depth: 0.05, width: 5, height: 2.65, loss: 0 }
        if (mode === 'screen') test.room.panels.push(panel)
        const run = new Rounds(residents, 2100, test)
        const w = run.world,
          s = w.state,
          [p, b] = s.people
        const samples = [],
          sounds = [],
          poses = []
        const mind = run.minds[0]
        const listen = mind.listen.bind(mind)
        mind.listen = (sound, visual) => {
          sounds.push(structuredClone(sound))
          listen(sound, visual)
        }
        run.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, actor, sector) {
            const image = eyes.read(s, actor, s.tick)
            const point = eyes.projections.orient(actor.id, s.tick, s.tick, sector)
            if (actor === p) samples.push([s.tick, sector, image.png, point])
            return point
          },
        })
        if (mode === 'said')
          mind.effect({
            tick: 0,
            kind: 'voice',
            actor: p.id,
            voice: { text: residents[0].words[0], volume: 'normal' },
          })
        w.enqueue(p.id, { action: 'wait', ticks: 82 })
        w.enqueue(b.id, { action: 'walk', to: { x, z: 2.06 } })
        const practice = new Practice(run)
        practice.guide(1, true)
        let loss
        for (let tick = 0; tick <= 280; tick++) {
          if (
            mode === 'lost' &&
            p.active?.command.action === 'wait' &&
            p.active?.command.ticks === 28 &&
            p.active.start + 22 === tick
          ) {
            loss = tick
            s.panels.push(panel)
            practice.log.input()
            eyes.arrange(s)
            eyes.projections.enableSpeechMotion([p.id, b.id])
          }
          poses.push(JSON.stringify(p))
          if (tick < 280) practice.step()
        }
        const tape = practice.log.export(residents, test)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let tick = 280; tick >= 0; tick--)
          if (JSON.stringify(replay.at(tick).people[0]) !== poses[tick]) throw Error('seek ' + tick)
        const lines = tape.turns.filter((t) => t.speech && t.seat === 0)
        const at = lines[0]?.tick
        const aim = at && replay.at(at).people[0].fixation?.target
        return {
          sounds: JSON.stringify(sounds),
          trace: JSON.stringify([sounds, samples, poses]),
          result: {
            side,
            mode,
            loss,
            lines: lines.length,
            at,
            aim: aim?.x,
            steps: sounds.filter((s) => s.sound === 'step').length,
            samples: samples.length,
          },
        }
      }
      let footsteps
      const output = []
      for (const mode of ['open', 'screen', 'lost', 'said']) {
        const a = scene(-1, mode),
          b = scene(1, mode)
        footsteps ??= a.sounds
        output.push({
          mode,
          left: a.result,
          right: b.result,
          same: a.trace === b.trace,
          fixed: footsteps === a.sounds && footsteps === b.sounds,
        })
      }
      return output
    },
    { residents, room },
  )
  console.log(JSON.stringify(results))
  for (const { mode, left, right, same, fixed } of results) {
    assert.ok(fixed && left.steps && right.steps)
    assert.equal(same, mode === 'screen')
    if (mode === 'open') {
      assert.equal(left.lines, 1)
      assert.equal(right.lines, 1)
      assert.ok(left.aim < -0.34 && right.aim > 0.34)
    } else {
      assert.equal(left.lines + right.lines, 0)
      if (mode === 'lost') assert.ok(left.loss && right.loss)
    }
  }
})
