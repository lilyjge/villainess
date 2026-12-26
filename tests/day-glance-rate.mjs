// Count looks and validate their aim after each choice. The detector's
// only access to the surrounding room is the current eye surface.
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import qing from '../src/day/qing.json' with { type: 'json' }

const seconds = Number(process.argv[2] ?? 120)
await visualWorker(async (page) => {
  const results = await page.evaluate(
    async ({ seconds, qing }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { cast } = await import('/src/day/room.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { torso } = await import('/src/world/posture.ts')
      const model = (await loadModel('/models/consort-day.glb')).scene
      const eyes = new Eyes(model)
      const verify = new Eyes(model)
      const result = []
      for (const [name, residents] of [
        ['court', cast],
        ['qing', qing],
        ['alone', [cast[0]]],
      ]) {
        const r = new Rounds(residents)
        const s = r.world.state
        let samples = 0
        const out = []
        verify.arrange(s)
        r.observe({
          arrange: (s) => eyes.arrange(s),
          projections: eyes.projections,
          listen(s, p, sector) {
            if (sector.heard === undefined) samples++
            return eyes.listen(s, p, sector)
          },
        })
        const practice = new Practice(r)
        const indications = [],
          looks = [],
          unknown = [],
          snapshots = []
        const start = performance.now()
        for (let i = 0; i < seconds * 60; i++) {
          practice.step()
          for (const [seat, p] of s.people.entries()) {
            const g = p.glance
            if (g?.indicated !== undefined && g.start === i)
              indications.push({ seat, tick: s.tick })
            if (g?.passing === undefined || g.start !== i || !g.patch) continue
            const distance = Math.min(
              ...s.people
                .filter((q) => q !== p)
                .map((q) => {
                  const a = torso(q, 1.57)
                  return Math.hypot(g.patch.x - a.x, g.patch.y - a.y, g.patch.z - a.z)
                }),
            )
            const info = [seat, s.tick, Math.round(distance * 1000)]
            looks.push(info)
            if (distance > 0.34) {
              const image = verify.read(s, p, s.tick)
              out.push({ seat, tick: s.tick, png: image.png })
              unknown.push({
                info,
                patch: g.patch,
                ground: s.people
                  .filter((q) => q !== p)
                  .map((q) => [q.id, torso(q, 1.57), q.support?.descent]),
              })
            }
          }
          if (i % 70 === 0 || s.people.some((p) => p.glance?.passing !== undefined))
            snapshots.push([s.tick, JSON.stringify(s.people)])
        }
        const elapsed = (performance.now() - start) / 1000
        const tape = practice.log.export(residents)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (const [tick, expected] of snapshots) {
          if (JSON.stringify(replay.at(tick).people) !== expected)
            throw Error('seek ' + name + ' ' + tick)
        }
        result.push({
          name,
          seconds,
          samples,
          checks: snapshots.length,
          elapsed: +elapsed.toFixed(2),
          looks: looks.length,
          indications,
          out,
          example: looks.slice(0, 4),
          unknown,
        })
      }
      return result
    },
    { seconds, qing },
  )
  await mkdir('test-results/day/views', { recursive: true })
  for (const { out, ...r } of results) {
    for (const frame of out)
      await writeFile(
        'test-results/day/views/glance-' + r.name + '-' + frame.tick + '.png',
        Buffer.from(frame.png.split(',')[1], 'base64'),
      )
    console.log(JSON.stringify(r))
  }
  assert.equal(results.at(-1).looks, 0)
  assert.ok(results.slice(0, 2).every((r) => !r.unknown.length))
  if (seconds >= 120) assert.ok(results[0].looks > 0 && results[1].looks > 0)
})
