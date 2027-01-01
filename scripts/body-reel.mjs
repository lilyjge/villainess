// Film the offline lab with the same recordings and cameras as the review.
// Render and encode in sequence. No GPU jobs or frame queues in the background.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { offline, out } from '../tests/body-page.mjs'

const { values } = parseArgs({
  options: { preview: { type: 'boolean' }, shot: { type: 'string' } },
})
const shots = [
  {
    name: 'Reach · open · 6 cm',
    recording: '720-open-6-wrist-update',
    start: 12,
    step: 3,
    frames: 114,
    title: 'A second look',
    note: 'The target slides 6 cm. A fresh eye frame changes the reach.',
  },
  {
    name: 'Reach · blind · 6 cm',
    recording: '720-blind-6-wrist-update',
    start: 12,
    step: 3,
    frames: 114,
    title: 'The same shift, hidden',
    note: 'A blind blocks the cue. The hand follows its first aim.',
  },
  {
    name: 'Reach · open · 6 cm',
    recording: '720-room-shift6-pixel-retry',
    start: 291,
    step: 4,
    frames: 108,
    title: 'A second try',
    note: 'After a miss, the fingers open. The hand withdraws, aims again and lifts.',
  },
  {
    name: 'Reach · open · 6 cm',
    recording: '720-room-shift6-pixel-retry',
    placement: true,
    start: 719,
    step: 2,
    frames: 142,
    title: 'The sleeve gets in the way',
    note: 'The ring marks the chosen pixel. The hand aims above the desk and drops the load.',
  },
  {
    name: 'Reach · open · 6 cm',
    recording: '720-room-shift6-pixel-clear',
    placement: true,
    start: 719,
    step: 2,
    frames: 142,
    title: 'One change to the same attempt',
    note: 'The operator finds a visible patch of the earlier colour. The load settles 195 mm across.',
  },
  {
    name: 'Operate · The apple room',
    recording: '720-room-recorded-wrist-update',
    start: 2940,
    step: 4,
    frames: 154,
    angle: 'Work area',
    title: 'After the walk around the desk',
    note: 'The fingers close, carry the load across and let go.',
  },
  {
    name: 'Shared tray · Take the weight',
    start: 138,
    step: 2,
    frames: 159,
    title: 'Sharing a loose load',
    note: 'An 8 mm rise of the receiving wrists lets both people support the tray.',
  },
  {
    name: 'Cord · catch on a peg',
    start: 0,
    step: 2,
    frames: 97,
    title: 'A flexible cord',
    note: 'Seventeen linked segments catch on a sliding peg.',
  },
  {
    name: 'Seam · break under load',
    start: 106,
    step: 2,
    frames: 110,
    title: 'When the seam gives way',
    note: 'The hand keeps its grip. The lower piece falls.',
  },
  {
    name: 'Pour · tip the cup · 64 samples',
    start: 28,
    step: 1,
    frames: 136,
    title: 'A measured pour',
    note: 'The hand lifts the lever. Blue samples represent 373 g of liquid.',
  },
  {
    name: 'Passage · Moon gate',
    start: 198,
    step: 3,
    frames: 164,
    title: 'Through the moon gate',
    note: 'The carrier pauses for 1.25 seconds, then walks on with the load.',
  },
]
const width = 1280,
  height = 720,
  fps = 30
const folder = out + 'reel/'
const preview = values.preview ?? false
const selected = values.shot === undefined ? null : Number(values.shot)
if (selected !== null) assert(preview && shots[selected - 1], 'Use --shot=1, … with --preview')
const path = out + 'Physical.mp4'
await mkdir(folder, { recursive: true })

// The spectator can see exact measurements. The inset is the unaltered
// delivered image. Only the replay's own operator ever issued commands.
function setup({ shot, width, height, index, count }) {
  const { lens, run } = palace
  palace.film(true)
  palace.frame(shot.angle ?? 'Scene')
  lens.resize(width, height)
  const full = document.createElement('canvas')
  full.width = width
  full.height = height
  const ctx = full.getContext('2d', { alpha: false })
  const ivory = '#fff8e7',
    gold = '#ffe2a6'
  const text = (s, x, y, font, fill = ivory, align = 'left') => {
    ctx.font = font
    ctx.textAlign = align
    ctx.fillStyle = fill
    ctx.fillText(s, x, y)
  }
  const shade = (a, b, opacity) => {
    const g = ctx.createLinearGradient(0, a, 0, b)
    g.addColorStop(0, 'rgba(21, 12, 11,' + opacity + ')')
    g.addColorStop(1, 'rgba(21, 12, 11, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, a, width, b - a)
  }
  const mono = '500 17px Menlo, monospace'
  const speed = shot.step / 2 + '×'
  // Freeze the actual decision image for the paired placement shots.
  // Draw a ring on the film only. The operator never sees this overlay.
  const still = shot.placement && run.senses.read(0).image
  const point = shot.placement && run.edits.find((e) => e.tick > shot.start && e.pixel)?.pixel.uv
  if (shot.placement && (!point || !still)) throw Error('Placement cue missing')
  let image, last
  window.captureScene = async (n) => {
    const tick = shot.start + shot.step * n
    run.advance(tick - run.w.tick, shot.recording ? 0 : Infinity)
    lens.draw(run.w)
    ctx.drawImage(lens.renderer.domElement, 0, 0, width, height)
    shade(0, 116, 0.76)
    shade(height, height - 220, 0.93)
    text(
      'A LIVING PALACE     /     MOTION STUDY      ' +
        String(index).padStart(2, '0') +
        '  of  ' +
        count,
      42,
      47,
      '600 17px -apple-system, Arial',
      gold,
    )
    text('Tick ' + tick + '   ·   ' + speed, width - 42, 47, mono, ivory, 'right')
    if (shot.recording) {
      const eye = still || run.senses.read(0).image
      if (!eye?.png) throw Error('Missing private camera')
      if (eye.frame !== last) {
        last = eye.frame
        image = new Image()
        image.src = eye.png
        await image.decode()
      }
      const x = width - 362,
        y = 73
      ctx.fillStyle = 'rgba(28,17,15,0.88)'
      ctx.fillRect(x - 3, y - 3, 326, 239)
      ctx.drawImage(image, x, y, 320, 200)
      if (point) {
        ctx.beginPath()
        ctx.arc(x + 320 * point[0], y + 200 * point[1], 9, 0, 2 * Math.PI)
        ctx.strokeStyle = '#361a11'
        ctx.lineWidth = 4
        ctx.stroke()
        ctx.strokeStyle = gold
        ctx.lineWidth = 2.5
        ctx.stroke()
      }
      text(
        (point ? 'Decision image' : 'Private eye') + '  ·  tick ' + eye.tick,
        x + 10,
        y + 224,
        mono,
      )
    }
    text(shot.title, 42, height - 87, '500 45px Georgia, serif')
    text(shot.note, 43, height - 45, '500 23px -apple-system, Arial')
    ctx.fillStyle = 'rgba(255,248,231,.3)'
    ctx.fillRect(0, height - 4, width, 4)
    ctx.fillStyle = gold
    ctx.fillRect(0, height - 4, (width * (index - 1 + (n + 1) / shot.frames)) / count, 4)
    return full.toDataURL('image/jpeg', 0.967).split(',')[1]
  }
}
async function begin(page, shot) {
  if (shot.recording) {
    const uri = new URL(page.url())
    uri.hash = new URLSearchParams({ recording: shot.recording, tick: String(shot.start) })
    await page.goto(uri.href)
    await page.reload()
    await page.waitForSelector('body[data-ready=true]', { timeout: 60000 })
    const a = JSON.parse(await readFile(out + 'control/' + shot.recording + '.json', 'utf8'))
    assert.deepEqual(await page.evaluate(() => palace.run.edits), a.edits)
    assert(shot.start + (shot.frames - 1) * shot.step <= a.current.tick)
  } else {
    await page.evaluate((shot) => {
      const s = palace.study(shot.name)
      if (!s || shot.start + (shot.frames - 1) * shot.step > s.duration)
        throw Error('Rebuild the lab for ' + shot.name)
      palace.load(s, { rate: 720 }, shot.start)
    }, shot)
  }
  assert.deepEqual(await page.evaluate(() => [palace.run.w.fixture.name, palace.run.w.tick]), [
    shot.name,
    shot.start,
  ])
}

await offline(
  async (page) => {
    const encoder = preview
      ? null
      : spawn(
          'ffmpeg',
          [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-filter_threads',
            '1',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
            '-threads',
            '1',
            '-c:v',
            'mjpeg',
            '-i',
            '-',
            '-an',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '16',
            '-threads',
            '1',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            folder + 'film.mp4',
          ],
          { stdio: ['pipe', 'inherit', 'inherit'] },
        )
    const exit = encoder && once(encoder, 'close')
    let count = 0
    try {
      for (const [i, shot] of shots.entries()) {
        if (selected !== null && selected !== i + 1) continue
        await begin(page, shot)
        await page.evaluate(setup, { shot, width, height, index: i + 1, count: shots.length })
        const frames = preview
          ? [0, Math.floor(shot.frames / 2), shot.frames - 1]
          : Array.from({ length: shot.frames }, (_, n) => n)
        for (const n of frames) {
          const jpeg = Buffer.from(await page.evaluate((n) => window.captureScene(n), n), 'base64')
          if (preview) await writeFile(folder + (i + 1) + '-' + frames.indexOf(n) + '.jpg', jpeg)
          else if (!encoder.stdin.write(jpeg)) await once(encoder.stdin, 'drain')
          count++
        }
        console.log(i + 1, shot.title, count, 'frames')
      }
    } finally {
      encoder?.stdin.end()
      if (exit) assert.equal((await exit)[0], 0, 'Video encoding failed')
    }
    if (!preview) {
      await rename(folder + 'film.mp4', path)
      console.log(path, (count / fps).toFixed(2), 'seconds')
    }
  },
  width,
  height,
)
