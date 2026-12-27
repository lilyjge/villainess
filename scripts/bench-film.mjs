// Drive the offline viewer by sample number. Slow rendering cannot change
// the recorded motion or the spacing of video frames.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
const dir = 'test-results/bench/'
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(dir + 'review.html').href)
  await page.waitForSelector('body[data-ready=true]')
  await page.addStyleTag({
    content: `
 footer,#metrics,button,select{display:none}
 #note{max-width:none;font:22px Georgia;color:#1c594d;margin-top:12px}
 .transport{border:0}
 .transport::before{content:'Half speed'}
 header::after{content:attr(data-trial);font:30px Georgia}
 `,
  })
  const video = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '24',
      '-c:v',
      'mjpeg',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '17',
      '-movflags',
      '+faststart',
      dir + 'comparison.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const exit = once(video, 'close')
  try {
    for (const [label, caption] of Object.entries({
      Centre: 'Both powered hinges slide the block. Driven follows a prescribed path.',
      Offset: 'Moving the block 65 mm sideways turns more of the push into rotation.',
      Heavy:
        'The powered hinges stall. The prescribed pad pushes the 8 kg block as far as the light one.',
      Recoil: 'Free the support along one axis and the base slides backwards.',
      'Remove barrier': 'The fixed stop comes out at 0.6 s. Watch the hinges resume their swing.',
      'Cancel touching':
        'Power cuts out at 0.383 s. The block keeps the momentum it already gained.',
      'Elastic drop': 'A vertical drop exposes sideways drift in this Rapier configuration.',
      Pendulum: 'With motors off, both hinges reproduce the expected 1.11 s period.',
    })) {
      console.log(label)
      await page.evaluate(
        ({ label, caption }) => {
          function select(id, value) {
            const el = document.querySelector(id)
            el.value = value
            el.dispatchEvent(new Event('change'))
          }
          select('#trial', label)
          select(
            '#pair',
            label === 'Recoil' ? 'Reaction' : label === 'Remove barrier' ? 'Joint' : 'Tick mean',
          )
          document.querySelector('header').dataset.trial = label
          document.querySelector('#note').textContent = caption
        },
        { label, caption },
      )
      for (let i = 0; i < 96; i++) {
        await page.evaluate((index) => window.bench.show(index), i * 15)
        const bytes = await page.screenshot({ type: 'jpeg', quality: 94 })
        if (!video.stdin.write(bytes)) await once(video.stdin, 'drain')
      }
    }
  } finally {
    video.stdin.end()
  }
  if ((await exit)[0] !== 0) throw Error('FFmpeg failed')
} finally {
  await browser.close()
}
