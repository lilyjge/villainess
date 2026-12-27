import { visualWorker } from './visual-worker.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import take from '../room/first.json' with { type: 'json' }

const dir = 'test-results/room'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  await page.evaluate(async (tape) => {
    const { World } = await import('/src/world/world.ts')
    const { room } = await import('/src/room/setup.ts')
    const world = new World(room)
    const s = world.state,
      p = s.people[0]
    const stage = new Stage(scene)
    stage.arrange(s)
    eyes.arrange(s)
    const camera = eyes.camera.clone()
    const out = document.createElement('canvas')
    out.width = 1800
    out.height = 662
    const ctx = out.getContext('2d')
    const renderer = eyes.renderer
    let index = 0
    window.draw = async (tick) => {
      while (s.tick < tick) {
        if (tape[index]?.start === s.tick) world.enqueue(p.id, tape[index++].command)
        world.step()
      }
      ctx.fillStyle = '#191d1c'
      ctx.fillRect(0, 0, out.width, out.height)
      const view = eyes.detailed(s, p, s.tick + 1)
      const image = new Image()
      image.src = view.png
      await image.decode()
      ctx.drawImage(image, 904, 66)
      stage.pose(s)
      camera.position.set(-2.16, 2.14, 1.25)
      camera.lookAt(p.x * 0.78, 1.14, p.z * 0.85 + 0.06)
      camera.fov = (2 * Math.atan(1.07 / Math.hypot(p.x + 2.16, 1, p.z - 1.25)) * 180) / Math.PI
      camera.updateProjectionMatrix()
      renderer.shadowMap.needsUpdate = true
      renderer.render(stage.scene, camera)
      ctx.drawImage(renderer.domElement, 0, 66)
      ctx.fillStyle = '#f3e9d5'
      ctx.font = '26px Georgia'
      ctx.fillText('The apple    /    Room view', 26, 42)
      ctx.fillText('Through my eyes', 930, 42)
      ctx.font = '18px monospace'
      ctx.fillStyle = '#e8bb85'
      ctx.fillText((tick / 60).toFixed(2) + ' s', 1670, 41)
      const command = tape.find((t) => t.start <= tick && tick < t.end)?.command
      const label =
        command?.action === 'reach'
          ? 'Reach with ' + command.hand + ' hand'
          : (command?.action ?? 'Rest')
      ctx.fillText(label.toUpperCase(), 26, 651)
      const held = s.items.find((i) => i.location.owner === p.id)
      ctx.fillText(
        held
          ? held.location.hand.toUpperCase() +
              ' HAND   /   ' +
              (held.kg > p.lift * 0.5 ? 'HEAVY' : 'LIGHT') +
              ' LOAD'
          : 'HANDS EMPTY',
        930,
        651,
      )
      return out.toDataURL('image/jpeg', 0.94)
    }
  }, take)
  const still = process.argv.includes('--stills')
  const stream = still
    ? null
    : spawn(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          '30',
          '-vcodec',
          'mjpeg',
          '-i',
          '-',
          '-an',
          '-vcodec',
          'libx264',
          '-threads',
          '4',
          '-crf',
          '16',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          dir + '/apple.mp4',
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      )
  const done = stream && once(stream, 'exit')
  try {
    const ticks = still
      ? [0, 300, 510, 766, 851]
      : Array.from({ length: 456 }, (_, i) => Math.min(i * 2, 851))
    for (const t of ticks) {
      const bytes = Buffer.from(
        (await page.evaluate((t) => window.draw(t), t)).split(',')[1],
        'base64',
      )
      if (!stream) await writeFile(dir + '/review-' + t + '.jpg', bytes)
      else if (!stream.stdin.write(bytes)) await once(stream.stdin, 'drain')
    }
  } finally {
    stream?.stdin.end()
    if (done && (await done)[0] !== 0) throw Error('Encoding failed')
  }
})
