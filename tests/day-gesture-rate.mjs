// Hold out the actual palace, lighting, poses, angles and backgrounds.
// Send ordinary motor commands. Only the analysis uses their direction.
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const places = [
  ['gallery', -0.65, 2.55, -0.7, 0.32],
  ['gallery', 0.8, -3.2, 0.64, 0.2],
  ['door', -1.6, 3.43, -4.08, 3.43],
  ['chamber', -3.4, 4.6, -5.5, 3.54],
  ['court', 0, -6.2, -1.74, -8.57],
  ['court', -2.6, -7.17, 0.95, -7.21],
  ['moon', 1.65, -9.4, 1.68, -12.33],
  ['garden', 3.49, -8.96, 1.92, -6.14],
  ['north', -0.42, -17.31, -0.36, -19.77],
  ['north', 2, -18.45, -1.81, -18.55],
]
await mkdir('test-results/day/views', { recursive: true })
await visualWorker(async (page) => {
  const { rows, images } = await page.evaluate(async (places) => {
    const { World } = await import('/src/world/world.ts')
    const { dayScene, cast } = await import('/src/day/room.ts')
    const { JointLook } = await import('/src/agent/joint-look.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const rows = [],
      images = {}
    for (const [i, [place, x, z, u, v]] of places.entries()) {
      const trial = dayScene({
        residents: cast.slice(0, 2),
        northHall: true,
        bench: true,
        screens: true,
        socialGaze: 'motion',
        balanced: true,
        eyeHead: true,
        planted: true,
        responsive: true,
      })
      const yaw = Math.atan2(x - u, z - v)
      Object.assign(trial.setup.people[0], {
        x,
        z,
        yaw: yaw + Math.PI + (i % 2 ? 0.137 : -0.09),
        gaze: { yaw: 0, pitch: 0.07 },
      })
      Object.assign(trial.setup.people[1], {
        x: u,
        z: v,
        yaw: yaw + (i % 2 ? 0.11 : -0.08),
        gaze: { yaw: 0, pitch: 0.075 },
      })
      for (const hand of ['left', 'right'])
        for (const sign of [-1, 1]) {
          for (const gesture of [0.53, 0.83, 1.06, 'head', 'reach', 'bow']) {
            const w = new World(trial.setup),
              s = w.state,
              [a, b] = s.people
            eyes.arrange(s)
            eyes.projections.enableSpeechMotion([b.id])
            const detector = new JointLook(i + 238)
            const turn = sign * (typeof gesture === 'number' ? gesture : 0.77)
            const target = yaw + Math.PI - turn
            const d = gesture === 'reach' ? 0.51 : 3.65
            const toward = {
              x: x + Math.sin(target) * d,
              y: gesture === 'reach' ? 1.04 : i % 2 ? 0.95 : 1.32,
              z: z + Math.cos(target) * d,
            }
            if (gesture === 'bow') w.enqueue(a.id, { action: 'bow', lowerEyes: true })
            else {
              if (gesture === 'reach') w.enqueue(a.id, { action: 'reach', hand, at: toward })
              else if (gesture !== 'head')
                w.enqueue(a.id, { action: 'point', hand, toward, ticks: 96 })
              w.fixate(a.id, toward, 96)
            }
            const observed = []
            let at = 0,
              side = 0
            for (const tick of [0, 10, 20, 30, 40, 50, 60, 70]) {
              w.advance(tick - s.tick)
              const image = eyes.read(s, b, tick)
              if (gesture === 0.83 && hand === 'right' && sign === 1 && [30, 70].includes(tick))
                images[i + '-' + tick] = image.png
              if (
                detector.observe(b, tick, () => {
                  const cues = eyes.projections.gestures(b.id, tick, tick, b.yaw + b.gaze.yaw)
                  if (cues.length) observed.push([tick, ...cues.map((c) => c.side)])
                  return cues
                })
              ) {
                at = tick
                side = Math.sign(b.glance.yaw)
              }
            }
            const failed = w.events.some((e) => e.kind === 'fail')
            rows.push({ i, place, gesture, hand, sign, observed, at, side, failed })
          }
        }
    }
    return { rows, images }
  }, places)
  for (const [k, png] of Object.entries(images))
    await writeFile(
      'test-results/day/views/indicated-' + k + '.png',
      Buffer.from(png.split(',')[1], 'base64'),
    )
  await writeFile('test-results/day/gesture-rate.json', JSON.stringify(rows))
  const groups = {}
  for (const row of rows) {
    const group = (groups[row.i + ' ' + row.place] ??= {
      correct: 0,
      wrong: 0,
      missed: 0,
      false: 0,
      abstained: 0,
      failed: 0,
    })
    if (row.failed) group.failed++
    else if (typeof row.gesture !== 'number') group[row.side ? 'false' : 'abstained']++
    else group[!row.side ? 'missed' : row.side === row.sign ? 'correct' : 'wrong']++
  }
  console.table(groups)
  const total = Object.values(groups).reduce((s, g) => {
    for (const [k, n] of Object.entries(g)) s[k] = (s[k] ?? 0) + n
    return s
  }, {})
  console.log(total)
  assert.equal(total.failed, 0)
  assert.ok(total.correct >= 85 && total.wrong <= 2)
  assert.ok(total.false <= 3)
})
