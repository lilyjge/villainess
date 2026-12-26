import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const sources = process.argv.slice(2)
if (!sources.length) sources.push(null)
await visualWorker(async (page) => {
  for (const [index, path] of sources.entries()) {
    const tape = path ? JSON.parse(await readFile(path + '/day.json', 'utf8')) : null
    if (tape) tape.turns = []
    const checks = await page.evaluate(async (tape) => {
      const { ActionCamera } = await import('/src/day/camera.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Viewer } = await import('/src/viewer.ts')
      const { v, loadModel } = await import('/src/motion/rig.ts')
      const canvas = document.createElement('canvas')
      canvas.style = 'display:block;position:fixed;inset:0;width:640px;height:360px;'
      document.body.append(canvas)
      const viewer = new Viewer(canvas, (await loadModel('/models/consort-day.glb')).scene)
      const recording = tape ? new Replay(tape) : null
      const local = tape ? null : new Rounds()
      const auto = new ActionCamera()
      const sheet = document.createElement('canvas')
      sheet.width = 960
      sheet.height = 1350
      const ctx = sheet.getContext('2d')
      let seat = 0,
        samples = 0,
        frames = 0
      const missed = [],
        cuts = []
      const seats = new Set()
      for (let tick = 0; tick <= (recording?.end ?? 3600); tick += 6) {
        if (local) while (local.world.state.tick < tick) local.step()
        const s = recording ? recording.at(tick) : local.world.state
        if (!tick) viewer.arrange(s)
        const focus = auto.follow(s, seat)
        seat = focus.seat
        seats.add(seat)
        if (focus.cut) {
          cuts.push([tick, seat, focus.kind])
          viewer.frame('figure', s, seat)
        }
        viewer.lens.direct(focus.height, focus.yaw, focus.tilt, focus.x, focus.y, focus.z)
        viewer.draw(s, seat, 0.1, focus.cut)
        if (tick % 60 !== 0 && !focus.cut) continue
        const p = s.people[seat]
        const rig = viewer.stage.rigs.get(p.id)
        const head = rig.world('Head', v())
        head.y += 0.06
        const point = head.project(viewer.lens.camera)
        const who = viewer.pick(320 * (point.x + 1), 180 * (1 - point.y))
        samples++
        const miss = who !== p.id
        if (miss) missed.push(tick)
        if ((miss || focus.cut) && frames < 40) {
          const x = (frames % 4) * 240,
            y = Math.floor(frames / 4) * 135
          ctx.drawImage(canvas, x, y, 240, 135)
          ctx.fillStyle = miss ? '#a00' : '#111d'
          ctx.fillRect(x, y, 112, 15)
          ctx.fillStyle = '#fff'
          ctx.fillText([tick, p.id.slice(-1), focus.kind].join(' / '), x + 4, y + 11)
          frames++
        }
      }
      const url = sheet.toDataURL('image/jpeg', 0.9)
      viewer.renderer.dispose()
      canvas.remove()
      return { frames, url, missed, cuts, seats: [...seats], samples }
    }, tape)
    const { url, ...info } = checks
    await writeFile(dir + '/sequence-' + index + '.jpg', Buffer.from(url.split(',')[1], 'base64'))
    console.log({
      path,
      shots: info.cuts.length,
      minimum: Math.min(...info.cuts.slice(1).map((s, i) => s[0] - info.cuts[i][0])),
      missed: info.missed,
      samples: info.samples,
      seats: info.seats,
    })
    assert.ok(info.cuts.length > 1)
    assert.deepEqual(info.missed, [], 'The target head was obscured at a sampled frame')
    assert.ok(
      info.cuts.slice(1).every((shot, i) => shot[0] - info.cuts[i][0] >= 60),
      'Changes faster than one second',
    )
  }
})
