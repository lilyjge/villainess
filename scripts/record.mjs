// Capture the actual Three.js canvas at a fixed 30 fps. Pass --stills to
// inspect the cuts quickly. No screen recording permissions are needed.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const stills = process.argv.includes('--stills')
const live = process.argv.includes('--dev')
const width = stills ? 960 : 1920,
  height = stills ? 540 : 1080
const fps = 30
const url = live
  ? 'http://127.0.0.1:5173/'
  : pathToFileURL('output/protagonist/The-Crimson-Sachet.html').href
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args:
    process.platform === 'darwin'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : [],
})
let ffmpeg
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250))
  })
  if (!live) await page.context().setOffline(true)
  await page.goto(url)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  await page.waitForTimeout(420)
  await mkdir('test-results/film', { recursive: true })
  await mkdir('output/protagonist', { recursive: true })
  if (!stills) {
    await page.screenshot({ path: 'output/protagonist/Gallery.png' })
    await page.keyboard.press('1')
    await page.waitForTimeout(1020)
    await page.screenshot({ path: 'output/protagonist/Portrait.png' })
  }
  await page.evaluate(() => {
    window.court.rehearse(true)
    window.court.pause()
  })
  let ended
  if (!stills) {
    ffmpeg = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        '-',
        '-an',
        '-vcodec',
        'libx264',
        '-threads',
        '4',
        '-preset',
        'medium',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-metadata',
        'title=The Crimson Sachet — The young consort',
        'output/protagonist/Through-the-Moon-Gate.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    ended = once(ffmpeg, 'exit')
  }
  const marks = [
    0, 1.6, 3.7, 4.4, 6.8, 8.3, 8.4, 10.9, 13.6, 14.6, 15.6, 17.6, 17.8, 18.8, 20.1, 20.2, 21.3,
    21.7, 22.2, 22.3, 23.6, 24.8, 26.4, 27.35,
  ]
  const frames = stills
    ? marks.map((t) => Math.round(t * fps))
    : Array.from({ length: 28 * fps }, (_, i) => i)
  let previous = 0
  for (const [i, frame] of frames.entries()) {
    const step = (frame - previous) / fps
    previous = frame
    const data = await page.evaluate((delta) => {
      if (!window.court.advance(delta)) throw Error('Failed to step the simulation')
      return document.querySelector('canvas').toDataURL('image/jpeg', 0.955).split(',')[1]
    }, step)
    const jpg = Buffer.from(data, 'base64')
    assert(jpg.length > 8000, 'Empty frame at ' + frame)
    if (stills) await writeFile('test-results/film/' + String(i).padStart(2, '0') + '.jpg', jpg)
    else if (!ffmpeg.stdin.write(jpg)) await once(ffmpeg.stdin, 'drain')
    if (!stills && i % 150 === 0) console.log('Recorded', i / fps, 's')
  }
  if (ffmpeg) {
    ffmpeg.stdin.end()
    const [status] = await ended
    assert.equal(status, 0)
  }
  const result = await page.evaluate(() => window.court.observe())
  assert(!result.rehearsing && result.carrying)
  assert.deepEqual(errors, [])
  console.log('Captured ' + frames.length + ' browser frames.')
} finally {
  if (ffmpeg?.exitCode === null) ffmpeg.kill()
  await browser.close()
}
