// Open each host archive in the real offline viewer. A time may occur both
// as a live observation and as a remembered image within a later decision.
import { chromium } from 'playwright'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const directories = process.argv.slice(2)
if (!directories.length) throw Error('Supply at least one study directory')
const browser = await chromium.launch({
  headless: true,
  channel: 'chromium',
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
      : [],
})
try {
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (!/^(file:|data:|blob:)/.test(req.url())) errors.push('Network request')
  })
  await page.goto(pathToFileURL('dist/Palace.html').href)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  for (const dir of directories) {
    const timeline = join(dir, 'timeline.json')
    const character = await access(timeline).then(
      () => true,
      () => false,
    )
    const { trials } = JSON.parse(
      await readFile(character ? timeline : join(dir, 'baseline.json'), 'utf8'),
    )
    assert(trials.length)
    let checked = 0
    for (const trial of trials) {
      const file = join(dir, trial.archive)
      const tape = JSON.parse(await readFile(file, 'utf8'))
      const witnesses = tape.moments.flatMap((m) => m.witnesses.filter((w) => w.seat === 0))
      const images = new Map()
      for (const [i, w] of witnesses.entries())
        for (const [j, image] of w.selected.images.entries()) images.set(image.frame, [i, j])
      await page.evaluate(() => window.court.select(0))
      await page.setInputFiles('#file', file)
      await page.waitForFunction(
        () => !document.querySelector('#file').value && window.court.stats().counts === null,
      )
      // An unselected memory can be absent from the spectator archive.
      // Every attention selection must be seekable there.
      const frames = character
        ? trial.samples.filter(
            (s) => s.kind === 'sight' && trial.attention.some((a) => a.frames.includes(s.frame)),
          )
        : trial.steps.flatMap((step) => [...step.input.images, step.after])
      for (const im of frames) {
        const indices = images.get(im.frame)
        assert(indices, 'Missing archived private frame')
        const state = await page.evaluate(([i, j]) => {
          const ok = window.court.seek(i, j)
          return {
            ok,
            tick: window.court.stats().tick,
            locked:
              document.querySelector('#play').disabled && document.querySelector('#aim').disabled,
            url: document.querySelector('#picture').src,
          }
        }, indices)
        assert(state.ok && state.locked && state.tick === im.tick)
        const expected = await readFile(join(dir, im.src))
        assert(expected.equals(Buffer.from(state.url.split(',')[1], 'base64')))
        checked++
      }
      // Seek backwards and forwards again. Both ownership and the audit
      // must still describe exactly the same recorded action.
      const end = await page.evaluate(() => {
        window.court.seek(0)
        window.court.latest()
        return {
          tick: window.court.observe().tick,
          items: window.court.observe().items,
          transfers: window.court.archive().effects.filter((e) => e.kind === 'transfer'),
        }
      })
      const final = tape.moments.find(
        (m) => m.state.tick === (character ? trial.end : trial.steps.at(-1).outcome.end),
      )
      assert.equal(end.tick, final.state.tick)
      assert.deepEqual(end.items, final.state.items)
      assert.deepEqual(
        end.transfers,
        tape.effects.filter((e) => e.kind === 'transfer'),
      )
    }
    console.log(
      dir,
      trials.length,
      'archives and',
      checked,
      'private frames matched after seeking.',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
