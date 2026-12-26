// Fixed views of the same fittings from the room and the gallery. Revisit
// the earlier private renderer after opening the new spectator furniture.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'

const directory = 'test-results/day/views'
await mkdir(directory, { recursive: true })
await visualWorker(async (page) => {
  const result = await page.evaluate(async () => {
    const { Viewer } = await import('/src/viewer.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const { standing } = await import('/src/world/footing.ts')
    const { cast } = await import('/src/day/room.ts')
    const { scene } = await loadModel('/models/consort-day.glb')
    const eyes = new Eyes(scene)
    const s = new Rounds(cast.slice(0, 1)).world.state
    Object.assign(s.people[0], {
      x: -0.83,
      z: 3.34,
      yaw: -Math.PI / 2,
      gaze: { yaw: 0, pitch: 0.25 },
    })
    s.people[0].feet = standing(s.people[0])
    const copy = structuredClone(s)
    const earlier = structuredClone(s)
    delete earlier.joinery
    function sample(state) {
      eyes.arrange(state)
      return eyes.detailed(state, state.people[0], 1).png
    }
    const prior = sample(earlier)
    const canvas = document.createElement('canvas')
    canvas.style = 'position:absolute;inset:0;width:1440px;height:900px'
    document.body.append(canvas)
    const viewer = new Viewer(canvas, scene)
    const stages = [viewer.stage, eyes.stage]
    const current = sample(s)
    viewer.arrange(s)
    let deviation = 0,
      count = 0
    for (const stage of stages) {
      stage.pose(s)
      for (const [i, part] of s.panels.entries()) {
        if (part.finish !== 'lattice' && part.finish !== 'column') continue
        const group = stage.screens[i]
        group.updateMatrixWorld(true)
        let box
        group.traverse((o) => {
          if (!o.isInstancedMesh) return
          o.computeBoundingBox()
          const bound = o.boundingBox.clone().applyMatrix4(o.matrixWorld)
          if (box) box.union(bound)
          else box = bound
        })
        for (const [axis, dim] of [
          ['x', 'width'],
          ['y', 'height'],
          ['z', 'depth'],
        ]) {
          const base = part[axis] - (axis === 'y' ? 0 : part[dim] * 0.5)
          deviation = Math.max(deviation, base - box.min[axis], box.max[axis] - base - part[dim])
        }
        count++
      }
    }
    const frames = {},
      motion = {}
    const gl = viewer.renderer.getContext()
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight
    const buffer = new Uint8Array(w * h * 4)
    // Measure flashes as the eye moves less than a pixel, separating
    // changes past both endpoints from ordinary edge movement.
    function brightness() {
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buffer)
      const output = new Uint8Array(w * h)
      for (let i = 0, j = 0; i < output.length; i++, j += 4)
        output[i] = (0.299 * buffer[j] + 0.587 * buffer[j + 1] + 0.114 * buffer[j + 2]) | 0
      return output
    }
    function shot(name, eye, at, fov) {
      const camera = eyes.camera.clone()
      camera.fov = fov
      camera.updateProjectionMatrix()
      camera.position.set(...eye)
      const target = v(...at)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      viewer.stage.tick(0, camera.position, target)
      const render = () =>
        viewer.depth.render(
          viewer.renderer,
          viewer.stage.scene,
          camera,
          camera.position.distanceTo(target),
          false,
          true,
        )
      render()
      frames[name] = canvas.toDataURL('image/jpeg', 0.96)
      if (!['approach', 'gallery', 'inset', 'chamber', 'pillar', 'rail'].includes(name)) return
      const start = brightness()
      function move(x, y) {
        camera.setViewOffset(w, h, x, y, w, h)
        render()
        return brightness()
      }
      let sum = 0,
        n = 0,
        flashes = 0
      for (const [x, y] of [
        [1, 0],
        [0, 1],
      ]) {
        const end = move(x, y)
        for (const f of [0.25, 0.5, 0.75]) {
          const mid = move(x * f, y * f)
          for (let i = 0; i < mid.length; i++) {
            const excursion = Math.max(
              0,
              Math.min(start[i], end[i]) - mid[i],
              mid[i] - Math.max(start[i], end[i]),
            )
            sum += excursion
            if (excursion > 32) flashes++
            n++
          }
        }
      }
      const restored = move(0, 0)
      motion[name] = {
        mean: sum / n,
        flashes: flashes / n,
        restored: restored.every((v, i) => start[i] === v),
      }
    }
    shot('crossing', [1.43, 1.56, 4.22], [-2.1, 1.42, 2.81], 48)
    shot('approach', [0.31, 1.53, 5.05], [-0.5, 1.57, -8.2], 44)
    shot('gallery', [-0.32, 1.47, 1.57], [-2.3, 1.42, -3.15], 47)
    shot('chamber', [-2.96, 1.56, 3.39], [-5.3, 1.22, 3.29], 49)
    shot('inset', [-1.86, 1.32, 2.35], [-2.38, 1.18, 2.42], 39)
    shot('fromRoom', [-4.55, 1.5, 4.34], [-1.95, 1.56, 3.39], 51)
    shot('pillar', [1.58, 0.46, 0.89], [2.54, 0.31, 0.51], 48)
    shot('rail', [0.53, 1.51, 4.16], [2.19, 0.93, -0.45], 52)
    const same = sample(earlier) === prior && sample(s) === current
    return {
      frames,
      motion,
      deviation,
      count,
      same,
      different: prior !== current,
      intact: JSON.stringify(copy) === JSON.stringify(s),
    }
  })
  const { frames, deviation, count, same, different, intact, motion } = result
  console.log({ deviation, count, same, different, intact, motion })
  for (const [name, data] of Object.entries(frames))
    await writeFile(directory + '/join-' + name + '.jpg', Buffer.from(data.split(',')[1], 'base64'))
  assert(same && different && intact)
  assert.equal(Object.keys(motion).length, 6)
  for (const m of Object.values(motion)) {
    assert.ok(m.restored)
    assert.ok(m.mean < 0.55 && m.flashes < 0.001)
  }
  assert(count >= 24 && deviation < 0.00001)
})
