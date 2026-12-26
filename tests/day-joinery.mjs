// Fixed views of the same fittings from the room and the gallery. Revisit
// the earlier private renderer after opening the new spectator furniture.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'

const directory = 'test-results/day/views'
await mkdir(directory, { recursive: true })
await visualWorker(async (page) => {
  const { frames, deviation, count, same, different, intact } = await page.evaluate(async () => {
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
        if (part.finish !== 'lattice') continue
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
    const frames = {}
    function shot(name, eye, at, fov) {
      const camera = eyes.camera.clone()
      camera.fov = fov
      camera.updateProjectionMatrix()
      camera.position.set(...eye)
      const target = v(...at)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      viewer.stage.tick(0, camera.position, target)
      viewer.depth.render(
        viewer.renderer,
        viewer.stage.scene,
        camera,
        camera.position.distanceTo(target),
        false,
        true,
      )
      frames[name] = canvas.toDataURL('image/jpeg', 0.96)
    }
    shot('crossing', [1.43, 1.56, 4.22], [-2.1, 1.42, 2.81], 48)
    shot('approach', [0.31, 1.53, 5.05], [-0.5, 1.57, -8.2], 44)
    shot('gallery', [-0.32, 1.47, 1.57], [-2.3, 1.42, -3.15], 47)
    shot('chamber', [-2.96, 1.56, 3.39], [-5.3, 1.22, 3.29], 49)
    shot('inset', [-1.86, 1.32, 2.35], [-2.38, 1.18, 2.42], 39)
    shot('fromRoom', [-4.55, 1.5, 4.34], [-1.95, 1.56, 3.39], 51)
    shot('pillar', [1.41, 0.59, 0.71], [2.55, 0.52, 0.12], 48)
    const same = sample(earlier) === prior && sample(s) === current
    return {
      frames,
      deviation,
      count,
      same,
      different: prior !== current,
      intact: JSON.stringify(copy) === JSON.stringify(s),
    }
  })
  console.log({ deviation, count, same, different, intact })
  for (const [name, data] of Object.entries(frames))
    await writeFile(directory + '/join-' + name + '.jpg', Buffer.from(data.split(',')[1], 'base64'))
  assert(same && different && intact)
  assert(count >= 24 && deviation < 0.00001)
})
