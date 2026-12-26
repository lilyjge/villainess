// Count opportunities on recorded camera paths. Compare to the same
// viewpoints with the other figures hidden. No dispatches or model calls.
import { visualWorker } from '../scripts/visual-worker.mjs'
import { readFileSync } from 'node:fs'

for (const path of process.argv.slice(2)) {
  const { frames, turns } = JSON.parse(readFileSync(path + '/day.json', 'utf8'))
  const openings = turns.map((t) => [t.seat, t.opened])
  await visualWorker(async (page) => {
    const report = await page.evaluate(
      async ({ frames, openings }) => {
        const { loadModel } = await import('/src/motion/rig.ts')
        const { Eyes } = await import('/src/perception/eyes.ts')
        const { Sensors } = await import('/src/perception/sensors.ts')
        const { Replay } = await import('/src/day/tape.ts')
        const model = (await loadModel('/models/consort-day.glb')).scene
        const eyes = new Eyes(model)
        const first = frames[0]
        const { cast } = await import('/src/day/room.ts')
        const player = new Replay({
          version: 1,
          frames,
          turns: [],
          cast: cast.slice(0, first.people.length),
          usage: {
            attempts: 0,
            retries: 0,
            images: 0,
            tokens: 0,
            unreported: 0,
            model: 'recorded',
          },
        })
        eyes.arrange(first)
        eyes.projections.enableSpeechMotion(first.people.map((p) => p.id))
        const movement = []
        const events = Array.from({ length: player.end + 1 }, () => [])
        // Reconstruct motor events, including any updates between views.
        const { World } = await import('/src/world/world.ts')
        for (let i = 0; i < frames.length - 1; i++) {
          const w = new World({ state: frames[i], events: [] })
          w.advance(frames[i + 1].tick - frames[i].tick)
          for (const e of w.events) if (['move', 'gaze'].includes(e.kind)) events[e.tick].push(e)
        }
        const report = []
        const buffers = first.people.map((p) => [
          eyes.projections.glimpses(p.id, true, true),
          eyes.projections.glimpses(p.id, true, true),
        ])
        const known = first.people.map(
          (_, i) => new Set(openings.filter(([seat]) => seat === i).map(([, t]) => t)),
        )
        const readers = first.people.map(() => new Sensors(eyes.read))
        let shots = 0
        for (let tick = 0; tick <= player.end; tick++) {
          const s = player.at(tick)
          for (const [seat, p] of s.people.entries()) {
            const observed = readers[seat].sample(s, p, events[tick])
            const actual = observed.find((e) => e.sense === 'sight')
            if (!actual) continue
            shots++
            const heading = p.yaw + p.gaze.yaw
            // A colour sample belongs only to its own exposure.
            buffers[seat][0].observe(actual, false, heading)
            for (const [id, rig] of eyes.stage.rigs) rig.group.visible = id === p.id
            // Use a separate frame id for this discarded comparison.
            const alone = actual.moving
              ? actual
              : { ...actual, frame: actual.frame + 10000, ...eyes.read(s, p, actual.frame + 10000) }
            for (const rig of eyes.stage.rigs.values()) rig.group.visible = true
            buffers[seat][1].observe(alone, false, heading)
            for (const [index, b] of buffers[seat].entries()) {
              const cue = b.takeMotion(tick)
              if (cue) movement.push({ seat, tick, alone: !!index, ...cue })
            }
            if (known[seat].has(tick)) {
              const [withOthers, withoutOthers] = buffers[seat].map(
                (b) => b.take(tick)?.tick ?? null,
              )
              report.push({ seat, tick, withOthers, withoutOthers })
            }
          }
        }
        return {
          shots,
          movement,
          examined: report.length,
          opportunities: report.filter((r) => r.withOthers || r.withoutOthers),
        }
      },
      { frames, openings },
    )
    console.log(path, report)
  })
}
