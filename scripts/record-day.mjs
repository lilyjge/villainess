// Offline camera pass over a saved day. Only spoken lines and world motion
// are used. No personal images, reports, goals or inference enter the capture.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { visualWorker } from './visual-worker.mjs'
import { recordRoutines } from '../src/day/capture.ts'
import { Replay, readTape } from '../src/day/tape.ts'
import { delay, listen, rate, render } from '../src/day/sound.ts'

const flags = process.argv.slice(2)
const stills = flags.includes('--stills')
const sound = !stills && flags.includes('--sound')
const [session, shots, name = 'Recording'] = flags.filter((k) => !k.startsWith('--'))
assert.ok(
  session && /^[a-zA-Z0-9_-]+$/.test(name),
  'Pass a recording directory, optional shots.json and output name',
)
const fps = 30,
  width = stills ? 960 : 1920,
  height = (width * 9) / 16
const root = 'test-results/day'
const target = resolve(root, name + '.mp4')
const staging = resolve(root, name + '.' + process.pid + '.tmp.mp4')
const pcm = staging + '.f32'
const dir = resolve(root, 'views', name)
await mkdir(dir, { recursive: true })
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
const cuts = shots ? await json(shots) : undefined
if (cuts) assert.ok(Array.isArray(cuts) && cuts.length, 'Expected a camera list')
const previewSeconds = cuts ? Math.ceil(Math.max(...cuts.map((c) => c.end))) : 30
const source = readTape(
  session === 'preview' ? recordRoutines(previewSeconds) : await json(resolve(session, 'day.json')),
)
const { version, usage, frames, local } = source
const cast = source.cast.map(({ role }) => ({ role, goal: '-', identity: '-' }))
const turns = source.turns
  .filter((t) => t.speech && t.result.status === 'finished' && t.result.spoken !== false)
  .map(({ tick, seat, speech, result }) => ({
    tick: result.spokeAt ?? tick,
    seat,
    speech,
    result: { status: result.status, spoken: result.spoken },
  }))
  .sort((a, b) => a.tick - b.tick)
const tape = { version, cast, frames, turns, usage, local }
const begin = frames[0].tick / 60
const end = frames.at(-1).tick / 60
const views = cuts ?? [{ start: begin, end, mode: 'figure', seat: 0 }]
assert.ok(Array.isArray(views) && views.length, 'Expected at least one camera view')
// Follow each camera's seat. Include the tail of an impact that
// happened just before a cut. Keep the audio duration frame-exact.
function mix(replay, seat, first, count) {
  const n = Math.round((count * rate) / fps)
  const channels = new Float32Array(2 * n)
  replay.at(Math.max(replay.start, first - 60))
  replay.playTo(Math.min(replay.end, first + Math.ceil((count * 60) / fps)), (s, events) => {
    for (let j = events.length - 1; j >= 0 && events[j].tick === s.tick; j--) {
      const e = events[j]
      if (e.kind !== 'noise') continue
      const cue = listen(s, s.people[seat], e, events)
      if (!cue) continue
      const start = Math.round(rate * ((s.tick - first) / 60 + delay(cue)))
      const [l, r] = render(cue)
      for (let k = Math.max(0, -start); k < l.length && k + start < n; k++) {
        channels[2 * (k + start)] += l[k]
        channels[2 * (k + start) + 1] += r[k]
      }
    }
  })
  for (let j = 0; j < n; j++) {
    const gain = Math.min(1, j / 120, (n - 1 - j) / 120)
    for (const k of [2 * j, 2 * j + 1]) channels[k] = 0.91 * Math.tanh(1.4 * channels[k]) * gain
  }
  return Buffer.from(channels.buffer)
}
const timeline = []
const ranges = []
for (const [index, view] of views.entries()) {
  const { start, end: stop, seat, mode, from, to } = view
  assert.ok(
    [start, stop].every(Number.isFinite) &&
      start >= begin &&
      stop <= end &&
      stop > start &&
      Number.isSafeInteger(seat) &&
      cast[seat],
    'Invalid time or seat',
  )
  assert.ok(['figure', 'portrait', 'gallery', 'estate'].includes(mode))
  for (const pose of [from, to])
    if (pose) assert.ok(pose.length === 6 && pose.every(Number.isFinite) && pose[0] > 0)
  const count = Math.max(1, Math.round((stop - start) * fps))
  ranges.push({ seat, first: Math.round(start * 60), count })
  const sample = new Set([
    0,
    Math.floor(count * 0.25),
    Math.floor(count * 0.5),
    Math.floor(count * 0.75),
    count - 1,
  ])
  for (let i = 0; i < count; i++) {
    if (stills && !sample.has(i)) continue
    timeline.push({
      index,
      tick: Math.min(frames.at(-1).tick, Math.round(start * 60 + (i * 60) / fps)),
      t: i / Math.max(1, count - 1),
    })
  }
}
await visualWorker(async (page) => {
  await page.setViewportSize({ width, height })
  await page.evaluate(
    async ({ tape, views, width, height }) => {
      const { Viewer } = await import('/src/viewer.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { speakingTime } = await import('/src/day/journal.ts')
      const replay = new Replay(tape)
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'
      document.body.append(canvas)
      const viewer = new Viewer(canvas, (await loadModel('/models/consort-day.glb')).scene)
      viewer.arrange(replay.at(replay.start))
      const output = document.createElement('canvas')
      output.width = width
      output.height = height
      const ctx = output.getContext('2d', { alpha: false })
      const size = height / 1080
      const fonts = '"PingFang SC","Hiragino Sans GB",system-ui,sans-serif'
      window.capture = ({ index, tick, t }) => {
        const s = replay.at(tick)
        const { seat, mode, from, to, caption = true } = views[index]
        viewer.exterior(mode === 'estate')
        viewer.frame(mode === 'estate' ? 'gallery' : mode, s, seat)
        if (from) viewer.lens.direct(...from.map((x, i) => x + ((to?.[i] ?? x) - x) * t))
        viewer.draw(s, seat, 1 / 30, true)
        if (canvas.width !== width || canvas.height !== height)
          throw Error('Unexpected canvas size')
        ctx.drawImage(canvas, 0, 0)
        if (caption) {
          const speech = tape.turns.findLast(
            (e) => e.seat === seat && e.tick <= tick && tick - e.tick < speakingTime(e.speech.text),
          )
          if (speech) {
            ctx.save()
            ctx.scale(size, size)
            ctx.font = '500 38px ' + fonts
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            const text = tape.cast[seat].role + '  ·  ' + speech.speech.text
            const w = Math.min(1660, ctx.measureText(text).width) + 72
            ctx.beginPath()
            ctx.roundRect(960 - w / 2, 943, w, 80, 18)
            ctx.fillStyle = 'rgba(26,19,21,.8)'
            ctx.fill()
            ctx.fillStyle = '#fff8ea'
            ctx.fillText(text, 960, 985, w - 72)
            ctx.restore()
          }
        }
        return output.toDataURL('image/jpeg', 0.965).split(',')[1]
      }
    },
    { tape, views, width, height },
  )
  let encoder,
    done,
    audioCreated = false
  try {
    if (!stills) {
      if (sound) {
        const replay = new Replay(source)
        for (const { seat, first, count } of ranges) {
          await writeFile(pcm, mix(replay, seat, first, count), { flag: audioCreated ? 'a' : 'wx' })
          audioCreated = true
        }
      }
      encoder = spawn(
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
          ...(sound
            ? [
                '-f',
                'f32le',
                '-ar',
                String(rate),
                '-ac',
                '2',
                '-i',
                pcm,
                '-acodec',
                'aac',
                '-b:a',
                '160k',
              ]
            : ['-an']),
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
          staging,
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      )
      done = once(encoder, 'exit')
    }
    for (const [n, step] of timeline.entries()) {
      const data = await page.evaluate((params) => window.capture(params), step)
      const jpg = Buffer.from(data, 'base64')
      assert.ok(jpg.length > 6000, 'Empty capture at ' + step.tick)
      if (stills) await writeFile(resolve(dir, String(n).padStart(3, '0') + '.jpg'), jpg)
      else if (!encoder.stdin.write(jpg)) await once(encoder.stdin, 'drain')
      if (n % 150 === 0) console.log(n, '/', timeline.length)
    }
    if (encoder) {
      encoder.stdin.end()
      const [status] = await done
      assert.equal(status, 0)
      await rename(staging, target)
    }
    console.log(timeline.length, 'frames', stills ? dir : target)
  } finally {
    if (encoder?.exitCode === null) encoder.kill()
    if (audioCreated) await unlink(pcm)
  }
})
