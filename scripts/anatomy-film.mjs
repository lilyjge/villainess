// Reproduce the range checks with the same offline viewer, body and moves.
// This produces only a silent spectator recording. No motion tracks or
// interpolated poses are supplied to the renderer.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { offline } from '../tests/body-page.mjs'
import { PhysicalWorld } from '../src/physical/world.ts'
import { anatomyStudy } from '../src/content/anatomy.ts'
import { exercises, sample } from '../src/lab/exercises.ts'
import { hz } from '../src/physical/schema.ts'

const root = 'test-results/anatomy/'
const stills = process.argv.includes('--stills')
const width = 1280,
  height = 704,
  fps = 30
const shots = [
  ['Thumb to index', 'Thumb meets index', 'Index MCP', 'index_L', 'Thumb IP', 'thumbTip_L'],
  ['Thumb to little', 'Across the palm', 'Little MCP', 'little_L', 'Opposition', 'thumbOppose_L'],
  [
    'Curl, then fold thumb',
    'Fingers first, then thumb',
    'Middle PIP',
    'middlePIP_L',
    'Thumb IP',
    'thumbTip_L',
  ],
  [
    'Extend · fingers free',
    'Wrist extension with fingers free',
    'Wrist',
    'wrist_L',
    'Middle PIP',
    'middlePIP_L',
    'Relax fingers',
  ],
  [
    'Flex · fingers free',
    'Wrist flexion with fingers free',
    'Wrist',
    'wrist_L',
    'Middle PIP',
    'middlePIP_L',
    'Extend · fingers free',
  ],
  ['Bend elbow & pronate', 'Elbow and forearm', 'Elbow', 'elbow_L', 'Pronation', 'pronate_L'],
  ['Raise both arms', 'Arms overhead', 'Scapula', 'scapula_L', 'Upper arm', 'spread_L'],
  ['Turn head & eyes', 'Head and eyes', 'Neck turn', 'look', 'Eye turn', 'eyeYaw'],
  ['Rotate trunk', 'Turn through the trunk', 'Lumbar', 'lumbarTurn', 'Thoracic', 'twist'],
  ['Bend knees', 'Bend on both feet', 'Knee', 'knee_L', 'Ankle', 'ankle_L'],
  ['Lift individual toes', 'Individual toes', 'Big toe', 'hallux_L', 'Third toe', 'third_L'],
]
const w = new PhysicalWorld(anatomyStudy.fixture)
const movement = (label) => {
  const example = exercises.find((e) => e.label === label)
  assert(example, label)
  return {
    region: example.region,
    angle: example.angle ?? 'Front',
    orders: sample(w, 0, 'L', example),
  }
}
const takes = shots.map(([key, title, a, joint, b, other, prior], i) => ({
  title,
  a,
  joint,
  b,
  other,
  i,
  count: shots.length,
  ...movement(key),
  initial: prior ? movement(prior).orders : [],
}))
w.free()
await mkdir(root, { recursive: true })
await offline(
  async (page) => {
    await page.evaluate(() => palace.film(true))
    const encoder = stills
      ? null
      : spawn(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-threads',
            '1',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
            '-vcodec',
            'mjpeg',
            '-i',
            'pipe:0',
            '-an',
            '-filter_threads',
            '1',
            '-vcodec',
            'libx264',
            '-threads',
            '1',
            '-preset',
            'veryfast',
            '-crf',
            '17',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            root + 'Movement.mp4',
          ],
          { stdio: ['pipe', 'inherit', 'inherit'] },
        )
    const exit = encoder && once(encoder, 'close')
    let frames = 0
    try {
      for (const take of takes) {
        await page.evaluate(
          ({ take, width, height }) => {
            palace.load(palace.study('Human anatomy'), {}, 4)
            const { run, lens } = palace,
              { w } = run
            if (
              !w.rigs[0].axes.some((a) => a.name === take.joint) ||
              !w.rigs[0].axes.some((a) => a.name === take.other)
            )
              throw Error('Unknown meter')
            const send = (moves) => {
              for (const { order, delay } of moves)
                if (order.kind !== 'joint' || !run.send(0, order, delay))
                  throw Error('Bad movement')
            }
            if (take.initial.length) {
              send(take.initial)
              run.advance(90)
            }
            send(take.orders)
            Object.assign(lens.studio, { region: take.region, angle: take.angle, side: 'L' })
            palace.frame('Studio')
            const view = lens.renderer.domElement,
              canvas = document.createElement('canvas')
            if (view.width !== width || view.height !== height) throw Error('Unexpected viewport')
            canvas.width = width
            canvas.height = height + 96
            const c = canvas.getContext('2d', { alpha: false })
            const label = (text, x, y, font, color) => {
              c.font = font
              c.fillStyle = color
              c.fillText(text, x, y)
            }
            const read = (name) => ((w.joint('p0_' + name) * 180) / Math.PI).toFixed(1) + '°'
            let previous = 0
            window.solvedFrame = (t, total) => {
              run.advance(t - previous)
              previous = t
              palace.render()
              c.drawImage(view, 0, 0)
              c.fillStyle = '#102329'
              c.fillRect(0, height, width, 96)
              const number = (n) => String(n).padStart(2, '0')
              label(
                number(take.i + 1) + '   /   ' + number(take.count) + '     •     HUMAN ANATOMY',
                34,
                height + 29,
                'bold 14px Helvetica, sans-serif',
                '#88c9be',
              )
              label(take.title, 33, height + 68, '32px Georgia,serif', '#fff7df')
              for (const [name, joint, x] of [
                [take.a, take.joint, 842],
                [take.b, take.other, 1054],
              ]) {
                label(
                  name.toUpperCase(),
                  x,
                  height + 29,
                  'bold 14px Helvetica, sans-serif',
                  '#88c9be',
                )
                label(read(joint), x, height + 68, '28px Menlo, monospace', '#fff7df')
              }
              c.fillStyle = '#daa875'
              c.fillRect(0, height + 92, (width * (take.i + t / total)) / take.count, 4)
              return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
            }
          },
          { take, width, height },
        )
        const ticks = take.initial.length ? 108 : 96
        for (let t = stills ? ticks : 0; t <= ticks; t += hz / fps) {
          const image = Buffer.from(
            await page.evaluate(([t, d]) => window.solvedFrame(t, d), [t, ticks]),
            'base64',
          )
          if (t === ticks) await writeFile(root + 'Motion-' + (take.i + 1) + '.jpg', image)
          if (encoder && !encoder.stdin.write(image)) await once(encoder.stdin, 'drain')
          frames++
        }
        console.log(take.title, frames)
      }
    } finally {
      if (encoder) {
        encoder.stdin.end()
        const [code] = await exit
        assert.equal(code, 0)
      }
    }
  },
  width,
  height,
)
