// A spectator cut should leave sunlight alone, unlike a physical opening.
// Keep the light blocker outside the frame so all pixels are comparable.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
await visualWorker(async (page) => {
  const result = await page.evaluate(async () => {
    const { World } = await import('/src/world/world.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Viewer } = await import('/src/viewer.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const canvas = document.createElement('canvas')
    canvas.style = 'width:560px;height:720px;position:absolute;inset:0'
    document.body.append(canvas)
    const viewer = new Viewer(canvas, model)
    const eyes = new Eyes(model)
    const world = new World({
      floor: { left: -4, right: 4, near: 4, far: -4 },
      people: [{ id: 'a', x: 0, z: 0, yaw: 0 }],
      tables: [],
      items: [],
      cases: [],
      panels: [
        { x: 1.62, y: 0, z: -0.4, width: 0.1, depth: 3, height: 3.56, loss: 7, finish: 'plaster' },
      ],
    })
    const s = world.state
    eyes.arrange(s)
    const sight = () => eyes.read(s, s.people[0], s.tick).png
    const prior = sight()
    viewer.arrange(s)
    viewer.frame('figure', s, 0)
    viewer.lens.direct(2.3, 0, 0.1)
    viewer.draw(s, 0, 0.05, true)
    const screen = viewer.stage.screens[0]
    function sample(cut, removed = false) {
      viewer.stage.cut(screen, cut)
      screen.visible = !removed
      viewer.depth.render(viewer.renderer, viewer.stage.scene, viewer.lens.camera, 4.8, false, true)
      const pixels = new Uint8Array(canvas.width * canvas.height * 4)
      const gl = canvas.getContext('webgl2')
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const full = sample(false),
      hidden = sample(true),
      open = sample(true, true),
      restored = sample(false)
    // Remove only the near-field occlusion. This should brighten a
    // local patch beneath the shoes, independently of the key light.
    const shade = viewer.stage.grounding.mesh
    shade.visible = false
    const lifted = sample(false)
    shade.visible = true
    const changed = (b) => b.reduce((n, c, i) => n + Number(Math.abs(c - full[i]) > 1), 0)
    return {
      changed: changed(hidden),
      feet: changed(lifted),
      darker: lifted.filter((v, i) => v < full[i] - 1).length,
      privatePass: !!eyes.stage.grounding,
      removed: changed(open),
      restored: changed(restored),
      same: sight() === prior,
    }
  })
  console.log(result)
  assert.equal(result.changed, 0)
  assert.ok(result.removed > 10000)
  assert.equal(result.restored, 0)
  assert.equal(result.same, true)
  assert.equal(result.privatePass, false)
  assert.ok(result.feet > 50 && result.feet < 24000)
  assert.equal(result.darker, 0)
})
