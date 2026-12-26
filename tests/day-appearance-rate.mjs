// Diagnostic only. Compare inferred colour matches with the cast AFTER
// measuring each image. No identities, tints or poses enter the detector.
import { readFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'

for (const path of process.argv.slice(2)) {
  const { frames } = JSON.parse(await readFile(path + '/day.json', 'utf8'))
  await visualWorker(async (page) => {
    const data = await page.evaluate(async (frames) => {
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { cast } = await import('/src/day/room.ts')
      const { torso } = await import('/src/world/posture.ts')
      const { samples } = await import('/src/perception/appearance.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const replay = new Replay({
        version: 1,
        frames,
        turns: [],
        cast: cast.slice(0, frames[0].people.length),
        usage: { model: 'recorded' },
      })
      eyes.arrange(frames[0])
      const points = []
      let n = 0,
        heads = 0,
        empty = 0
      let visible = []
      const color = eyes.projections.colors.bind(eyes.projections)
      eyes.projections.colors = (id, frame, pixels) => {
        visible = samples(eyes.projections.records.get(id).get(frame), pixels)
        color(id, frame, pixels)
      }
      for (let tick = 0; tick <= replay.end; tick += 60) {
        const s = replay.at(tick)
        for (const [seat, p] of s.people.entries()) {
          const frame = ++n
          eyes.read(s, p, frame)
          const seen = []
          for (const [i, q] of s.people.entries()) {
            if (q === p) continue
            const { x, y, z } = torso(q, 1.58)
            const center = v(x, y, z)
            const pixel = center.clone().project(eyes.camera)
            if (
              center.distanceTo(eyes.camera.position) > 5.6 ||
              Math.abs(pixel.x) > 0.94 ||
              Math.abs(pixel.y) > 0.94 ||
              pixel.z >= 1
            )
              continue
            const target = eyes.projections.at(p.id, frame, [(pixel.x + 1) / 2, (1 - pixel.y) / 2])
            if (target && center.distanceTo(target) < 0.25) seen.push(i)
          }
          heads += seen.length
          for (const { point, tint } of visible) {
            let person = -1
            for (const [i, q] of s.people.entries()) {
              if (q === p) continue
              const { x, y, z } = torso(q, 1.58)
              if (v(x, y, z).distanceTo(point) < 0.27) person = i
            }
            points.push({ seat, tick, person, tint, visible: seen.includes(person) })
          }
          for (const [id, rig] of eyes.stage.rigs) rig.group.visible = id === p.id
          eyes.read(s, p, frame + 100000)
          empty += visible.length
          for (const rig of eyes.stage.rigs.values()) rig.group.visible = true
        }
      }
      return { n, heads, points, empty }
    }, frames)
    console.log(path, {
      pictures: data.n,
      heads: data.heads,
      found: data.points.filter((p) => p.visible).length,
      other: data.points.filter((p) => p.person < 0).length,
      empty: data.empty,
    })
    const percentile = (a, t) => a.sort((a, b) => a - b)[Math.floor(t * (a.length - 1))]
    for (let i = 0; i < frames[0].people.length; i++) {
      const rows = data.points.filter((p) => p.person === i)
      const range = [0, 1, 2].map((j) =>
        [0.1, 0.5, 0.9]
          .map((t) =>
            percentile(
              rows.map((r) => r.tint[j]),
              t,
            ),
          )
          .join('/'),
      )
      console.log('role', i, rows.length, range)
    }
    const yes = [],
      no = []
    for (const a of data.points)
      for (const b of data.points) {
        if (a.seat !== b.seat || a.tick - b.tick < 780 || a.person < 0 || b.person < 0) continue
        const diff = Math.max(...a.tint.map((x, i) => Math.abs(x - b.tint[i])))
        ;(a.person === b.person ? yes : no).push(diff)
      }
    for (const d of [2, 4, 6, 8, 10, 12, 14])
      console.log(
        'threshold',
        d,
        yes.filter((x) => x <= d).length + '/' + yes.length,
        'same,',
        no.filter((x) => x <= d).length + '/' + no.length,
        'other',
      )
  })
}
