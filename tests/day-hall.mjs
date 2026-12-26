import { visualWorker } from '../scripts/visual-worker.mjs'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const output = 'test-results/day/views'
await mkdir(output, { recursive: true })
await visualWorker(async (page) => {
  const { shots, summary } = await page.evaluate(async () => {
    const { Viewer } = await import('/src/viewer.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const canvas = document.createElement('canvas')
    canvas.style = 'display:block;position:fixed;inset:0;width:1360px;height:765px'
    document.body.append(canvas)
    const viewer = new Viewer(canvas, model)
    const eyes = new Eyes(model)
    const large = new Eyes(model, 896, 560)
    const day = new Rounds()
    const s = day.world.state
    viewer.arrange(s)
    eyes.arrange(s)
    large.arrange(s)
    const p = s.people[4]
    const shots = {},
      summary = []
    let frame = 0
    const take = (name, tick, h, yaw, tilt, dx, dy, dz, exterior = false, watch = false) => {
      while (s.tick < tick) day.step()
      viewer.exterior(exterior)
      viewer.frame('figure', s, 4)
      viewer.lens.direct(h, yaw, tilt, dx, dy, dz)
      viewer.draw(s, 4, 0.1, true)
      shots[name] = canvas.toDataURL('image/jpeg', 0.95)
      const head = viewer.stage.rigs.get(p.id).world('Head', v())
      head.y += 0.055
      head.project(viewer.lens.camera)
      const who = viewer.pick(680 * (head.x + 1), 382.5 * (1 - head.y))
      summary.push({ name, visible: who === p.id, x: p.x, z: p.z })
      if (watch) {
        shots[name + '-eye'] = eyes.read(s, p, ++frame).png
        shots[name + '-large'] = large.read(s, p, frame).png
      }
    }
    take('north-aerial', 10, 16.9, 0.83, 0.78, -1, 1.8, 2, true)
    take('north-front', 300, 4.9, 0.055, 0.1, -0.8, 0.69, -1.3, false, true)
    take('north-door', 442, 2.42, -0.63, 0.16, 0, 0.1, 0, false, true)
    take('north-step', 520, 2.5, 2.65, 0.15, 0, 0.12, 0, false, true)
    take('north-room', 700, 3.17, 0.42, 0.11, 0, 0.3, 0, false, true)
    take('north-portrait', 700, 0.68, -0.4, 0.04, 0, 0.03, 0)
    take('north-plan', 700, 7.4, 0.06, 0.94, 0, 0, 0)
    take('north-seated', 855, 1.85, 0.72, 0.13, 0.07, -0.07, 0.04, false, true)
    take('north-rising', 1063, 2.19, 1.07, 0.17, 0, 0, 0)
    return { shots, summary }
  })
  for (const [key, data] of Object.entries(shots))
    await writeFile(
      output + '/' + key + (key.includes('-eye') || key.includes('-large') ? '.png' : '.jpg'),
      Buffer.from(data.split(',')[1], 'base64'),
    )
  console.log(summary)
  assert.ok(summary.every((r) => r.visible))
  assert.ok(summary.at(-1).z < -17)
})
