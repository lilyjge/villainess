// Compare the posed eye socket, camera, pupils and nominal direction at
// each world step. Also seek backward through the same independent poses.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
const dir = 'test-results/day/views/'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { shots, peak, samples } = await page.evaluate(async () => {
    const { Rig, loadModel, v, rotation } = await import('/src/motion/rig.ts')
    const { poseBody, lookFromEyes } = await import('/src/motion/body.ts')
    const { court, cast } = await import('/src/day/room.ts')
    const { World } = await import('/src/world/world.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { Viewer } = await import('/src/viewer.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const eyes = new Eyes(model),
      alternative = eyes.camera.clone()
    const old = new Rig(model)
    const canvas = document.createElement('canvas')
    canvas.style = 'display:block;position:fixed;inset:0;width:880px;height:660px'
    document.body.append(canvas)
    const viewer = new Viewer(canvas, model)
    const w = new World({ ...court(cast.slice(0, 1), true, true, true).setup, eyeHead: true })
    const s = w.state,
      p = s.people[0]
    p.yaw = 0
    p.gaze = { yaw: 0, pitch: 0 }
    p.neck = { ...p.gaze }
    eyes.arrange(s)
    viewer.arrange(s)
    viewer.frame('figure', s, 0)
    viewer.lens.direct(0.48, 0, 0.025, 0, 0.045, 0)
    const shots = {},
      samples = [],
      poses = []
    const peak = { sight: 0, offset: 0, skull: 0, lead: 0, vertical: 0, horizontal: 0, travel: 0 }
    let last
    const inspect = (s, repeat = false) => {
      const p = s.people[0],
        camera = eyes.camera
      eyes.stage.pose(s)
      eyes.stage.eyes(camera, p)
      const rig = eyes.stage.rigs.get(p.id)
      const q = rotation()
      const origin = rig.socket('Head', v(0, 0.076, 0.089), q)
      if (origin.distanceTo(camera.position) > 1e-7) throw Error('eye socket disagreement')
      const iris = (key) => {
        const { weights, index } = rig.morphs.get(key)[0]
        return weights[index]
      }
      const u = iris('LookLeft') - iris('LookRight'),
        d = iris('LookDown') - iris('LookUp')
      const angle = camera.getWorldDirection(v()).applyQuaternion(q.clone().invert())
      if (Math.abs(angle.x) > 1e-5 && u * angle.x <= 0) throw Error('horizontal mismatch')
      if (Math.abs(angle.y) > 1e-5 && d * angle.y >= 0) throw Error('vertical mismatch')
      const trace = [...camera.position.toArray(), ...camera.quaternion.toArray(), u, d]
      if (repeat) {
        if (JSON.stringify(poses[s.tick].trace) !== JSON.stringify(trace))
          throw Error('seek ' + s.tick)
        return
      }
      poses.push({ s: structuredClone(s), trace })
      const neck = p.neck
      delete p.neck
      const prev = poseBody(old, s, p)
      lookFromEyes(alternative, old, p, prev.lower, prev.head)
      p.neck = neck
      peak.sight = Math.max(peak.sight, camera.quaternion.angleTo(alternative.quaternion))
      peak.offset = Math.max(peak.offset, camera.position.distanceTo(alternative.position))
      peak.vertical = Math.max(peak.vertical, Math.abs(d))
      peak.horizontal = Math.max(peak.horizontal, Math.abs(u))
      peak.lead = Math.max(peak.lead, Math.abs(p.gaze.yaw - neck.yaw))
      if (last) {
        peak.skull = Math.max(peak.skull, q.angleTo(last.q))
        peak.travel = Math.max(peak.travel, camera.position.distanceTo(last.origin))
      }
      last = { q, origin }
      if (
        [0, 3, 7, 13, 27, 50, 55, 60, 68, 91, 114, 145, 155, 168, 179, 228, 281].includes(s.tick)
      ) {
        samples.push({ t: s.tick, u, d, yaw: neck.yaw, pitch: neck.pitch })
        viewer.draw(s, 0, 0.05, true)
        shots[s.tick] = canvas.toDataURL('image/jpeg', 0.96)
      }
    }
    for (let i = 0; i <= 490; i++) {
      if (i === 0) w.fixate(p.id, { yaw: 0.96, pitch: 0.043 }, 50)
      if (i === 50) w.fixate(p.id, { yaw: -0.88, pitch: 0.045 }, 54)
      if (i === 104) w.fixate(p.id, { yaw: 0.005, pitch: -0.32 }, 47)
      if (i === 148) w.fixate(p.id, { yaw: 0.18, pitch: 0.52 }, 45)
      if (i === 196) {
        w.fixate(p.id, { yaw: -0.35, pitch: 0.15 }, 75)
        w.gesture(p.id, { axis: 'yaw', degrees: 15, cycles: 1 })
      }
      if (i === 260) w.gesture(p.id, { axis: 'pitch', degrees: 14, cycles: 1 })
      if (i === 320) w.enqueue(p.id, { action: 'bow', lowerEyes: true })
      inspect(s)
      w.step()
    }
    for (const record of poses.toReversed()) inspect(record.s, true)
    return { shots, peak, samples }
  })
  for (const [key, url] of Object.entries(shots))
    await writeFile(dir + 'eyes-' + key + '.jpg', Buffer.from(url.split(',')[1], 'base64'))
  console.log(peak)
  console.table(samples)
  assert.ok(peak.sight < 1e-6 && peak.offset < 0.055 && peak.travel < 0.013)
  assert.ok(peak.lead > 0.32 && peak.skull < 0.12)
  assert.ok(peak.vertical <= 0.87 && peak.horizontal <= 0.85)
  assert.ok(samples[1].u > 0.25 && samples[1].yaw < 0.09)
  assert.ok(samples[6].u < 0 && samples[6].yaw > 0)
})
