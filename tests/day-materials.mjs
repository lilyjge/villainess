// Fixed angles in the shade and in the yard. The spectator may change
// the finish without modifying the GLB shared with a private renderer.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 200))
  })
  const { photos, same, before, after, missed } = await page.evaluate(async () => {
    const { Viewer } = await import('/src/viewer.ts')
    const { World } = await import('/src/world/world.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { court, cast } = await import('/src/day/room.ts')
    const canvas = document.createElement('canvas')
    canvas.style = 'position:absolute;inset:0;width:720px;height:850px;'
    document.body.append(canvas)
    const { scene } = await loadModel('/models/consort-day.glb')
    const privateView = new Eyes(scene)
    const viewer = new Viewer(canvas, scene)
    const s = new World(court(cast.slice(0, 2), true, true, true, true).setup).state
    const [p, q] = s.people
    Object.assign(p, { x: 0.42, z: 0.1, yaw: 0, gaze: { yaw: 0, pitch: 0 } })
    Object.assign(q, { x: 0.48, z: 2.5, yaw: Math.PI, gaze: { yaw: 0, pitch: 0 } })
    const snapshot = structuredClone(s)
    function watch() {
      const t = structuredClone(snapshot)
      privateView.arrange(t)
      return privateView.detailed(t, t.people[1], 1).png
    }
    const original = watch()
    const photos = {},
      missed = []
    function signature() {
      const signatures = new Set()
      scene.traverse((o) => {
        if (o.material)
          signatures.add(
            [o.material.name, o.material.color.getHex(), o.material.customProgramCacheKey()].join(
              '/',
            ),
          )
      })
      return Array.from(signatures)
    }
    const before = signature()
    Object.assign(q, { x: -4.5, z: 2.5 })
    viewer.arrange(s)
    const locations = [
      ['gallery', 0.42, 0.1, 0],
      ['garden', 0.5, -7.7, 2.44],
      ['room', -4, -2.5, Math.PI / 2],
    ]
    for (const [name, x, z, yaw] of locations) {
      Object.assign(p, { x, z, yaw })
      s.tick += 60
      for (const [i, angle] of [0, -0.54, 1.36, Math.PI].entries()) {
        viewer.frame('portrait', s, 0)
        viewer.lens.direct(0.52, yaw + angle, 0.022, 0, 0.066)
        viewer.draw(s, 0, 0, true)
        photos[name + i] = canvas.toDataURL('image/png')
      }
      viewer.frame('figure', s, 0)
      viewer.lens.direct(2.18, yaw - 0.31, 0.044, 0, -0.031)
      viewer.draw(s, 0, 0, true)
      photos[name + '4'] = canvas.toDataURL('image/png')
      const rect = canvas.getBoundingClientRect()
      for (const height of [1.58, 1.04, 0.48, 0.22]) {
        const centre = v(p.x, height, p.z).project(viewer.lens.camera)
        const picked = viewer.pick(
          rect.left + (rect.width * (1 + centre.x)) / 2,
          rect.top + (rect.height * (1 - centre.y)) / 2,
        )
        if (picked !== p.id) missed.push([name, height])
      }
    }
    const same = watch() === original
    return { photos, same, before, after: signature(), missed }
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(missed, [])
  assert.equal(same, true)
  assert.deepEqual(before, after)
  const prefix = process.argv[2] ?? 'finish'
  for (const [name, png] of Object.entries(photos)) {
    assert.ok(png.length > 24000)
    await writeFile(
      dir + '/' + prefix + '-' + name + '.png',
      Buffer.from(png.split(',')[1], 'base64'),
    )
  }
  console.log(
    Object.keys(photos).length,
    'angles captured, matching private exposures and unchanged source materials',
  )
})
