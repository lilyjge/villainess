// Inspect the orienting cue on locked palace poses with and without
// bystanders. The simulator's original decisions are never changed.
import { readFileSync } from 'node:fs'
import { visualWorker } from '../scripts/visual-worker.mjs'

for (const path of process.argv.slice(2)) {
  const { frames, turns } = JSON.parse(readFileSync(path + '/day.json', 'utf8'))
  const speakers = turns.filter((t) => t.speech).map((t) => [t.seat, t.tick])
  await visualWorker(async (page) => {
    const report = await page.evaluate(
      async ({ frames, speakers }) => {
        const { loadModel, v } = await import('/src/motion/rig.ts')
        const { Eyes } = await import('/src/perception/eyes.ts')
        const { Replay } = await import('/src/day/tape.ts')
        const { cast } = await import('/src/day/room.ts')
        const { torso } = await import('/src/world/posture.ts')
        const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
        const replay = new Replay({
          version: 1,
          frames,
          turns: [],
          cast: cast.slice(0, frames[0].people.length),
          usage: {
            attempts: 0,
            retries: 0,
            images: 0,
            tokens: 0,
            unreported: 0,
            model: 'recorded',
          },
        })
        const times = new Set(speakers.map(([, tick]) => tick + 40))
        for (let i = 0; i <= replay.end; i += 60) times.add(i)
        eyes.arrange(frames[0])
        let n = 0,
          empty = 0,
          visible = 0,
          isolated = 0,
          found = 0,
          foundAlone = 0,
          matched = 0,
          other = 0
        const speech = { visible: 0, correct: 0, elsewhere: 0, abstained: 0 }
        const errors = []
        const moving = { correct: 0, elsewhere: 0, abstained: 0 }
        for (const tick of [...times].sort((a, b) => a - b)) {
          if (tick > replay.end) break
          // The earlier recordings publish a whole line at once. Sample
          // the same 40 ticks of each beginning for both selectors.
          const speaking = speakers.some(([, at]) => at + 40 === tick)
          if (speaking) {
            eyes.projections.enableSpeechMotion(frames[0].people.map((p) => p.id))
            for (let t = tick - 40; t < tick; t += 10) {
              const prev = replay.at(t)
              for (const p of prev.people) eyes.read(prev, p, 20000 + t)
            }
          }
          const s = replay.at(tick)
          for (const p of s.people) {
            const frame = ++n
            eyes.read(s, p, frame)
            const sector = { heading: p.yaw + p.gaze.yaw, side: 0 }
            const aim = eyes.projections.orient(p.id, frame, s.tick, sector)
            const motion = speaking
              ? eyes.projections.orient(p.id, frame, s.tick, { ...sector, heard: tick - 20 })
              : undefined
            // Positions and speaker labels used only to score a finished selection.
            const seen = []
            let right, alternative
            for (const [i, q] of s.people.entries()) {
              if (q === p) continue
              const { x, y, z } = torso(q, 1.58)
              const center = v(x, y, z)
              const distance = center.distanceTo(eyes.camera.position)
              const pixel = center.clone().project(eyes.camera)
              if (aim && center.distanceTo(aim) < 0.27) right = i
              if (motion && center.distanceTo(motion) < 0.27) alternative = i
              if (
                distance > 5.6 ||
                Math.abs(pixel.x) > 0.94 ||
                Math.abs(pixel.y) > 0.94 ||
                pixel.z >= 1
              )
                continue
              const target = eyes.projections.at(p.id, frame, [
                (pixel.x + 1) / 2,
                (1 - pixel.y) / 2,
              ])
              if (target && center.distanceTo(target) < 0.25) seen.push(i)
            }
            for (const [i, at] of speakers) {
              if (at + 40 !== tick || !seen.includes(i)) continue
              speech.visible++
              if (!motion) moving.abstained++
              else if (alternative === i) moving.correct++
              else moving.elsewhere++
              if (!aim) speech.abstained++
              else if (right === i) speech.correct++
              else speech.elsewhere++
            }
            if (seen.length) visible++
            if (seen.length === 1) isolated++
            if (aim) {
              if (right != null) matched++
              else {
                other++
                if (errors.length < 4) errors.push({ tick, id: p.id, aim })
              }
              if (seen.includes(right)) {
                found++
                if (seen.length === 1) foundAlone++
              }
            }
            for (const [id, rig] of eyes.stage.rigs) rig.group.visible = id === p.id
            eyes.read(s, p, frame + 10000)
            if (eyes.projections.orient(p.id, frame + 10000, s.tick, sector)) empty++
            for (const rig of eyes.stage.rigs.values()) rig.group.visible = true
          }
        }
        return {
          n,
          empty,
          visible,
          found,
          isolated,
          foundAlone,
          matched,
          other,
          speech,
          moving,
          errors,
        }
      },
      { frames, speakers },
    )
    console.log(path, JSON.stringify(report))
  })
}
