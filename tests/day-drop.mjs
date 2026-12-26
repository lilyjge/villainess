// A person can enter the offline court and physically alter a familiar
// object. Inspect the saved tape outside the browser, including a seek.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Replay } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  page.setDefaultTimeout(9000)
  page.on('request', (req) => {
    if (req.url().startsWith('http')) errors.push(req.url())
  })
  page.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  const click = (id) => page.locator('#' + id).click()
  const select = (id, value) => page.selectOption('#' + id, value)
  const wait = (text) =>
    page.waitForFunction(
      (s) => document.querySelector('#guideState').textContent.startsWith(s),
      text,
    )
  const shot = async (name) => {
    await page.waitForTimeout(150)
    await page.screenshot({ path: dir + '/drive-' + name + '.jpg', quality: 94 })
  }
  const status = () => page.innerText('#guideState')
  const outcomes = []
  for (const act of ['drop', 'toss', 'throw', 'strike']) {
    await page.goto(pathToFileURL(resolve('dist/Court.html')).href + '?test=' + act)
    await click('setup')
    await click('qing')
    await select('which', '1')
    await click('asRole')
    await page.waitForSelector('#practice')
    await click('play')
    const striking = act === 'strike'
    await select('aimMode', striking ? 'strike' : 'reach')
    if (striking) {
      await select('force', '1')
      await select('limb', 'foot')
      assert.equal(await page.getAttribute('#handSide', 'aria-label'), 'Foot')
      await select('limb', 'hand')
      await shot('tap')
    }
    await page.mouse.click(890, 655)
    await click('play')
    if (!striking) {
      await wait('picked up')
      await wait('standing')
      await select('motion', act)
      await wait(act === 'drop' ? 'let go' : 'tossed')
    }
    await page.waitForTimeout(1600)
    console.log(act, await status())
    await shot(act)
    await click('leave')
    const file = page.waitForEvent('download')
    await click('saveLocal')
    const tape = JSON.parse(await readFile(await (await file).path(), 'utf8'))
    const replay = new Replay(tape)
    const log = entries(tape).filter((e) => e.kind === 'contact')
    const tick = log.at(-1)?.tick
    const endpoint = structuredClone(replay.at(replay.end).items[0])
    console.log(act, log, endpoint.location)
    assert.equal(tape.usage.attempts, 0)
    assert(tick > 0)
    assert(endpoint.momentum)
    assert.match(log.at(-1).words, striking ? /Struck/ : act === 'drop' ? /Let go/ : /Threw/)
    assert(!replay.at(tick - 1).items[0].momentum)
    assert(replay.at(tick).items[0].momentum)
    assert.deepEqual(replay.at(replay.end).items[0], endpoint)
    outcomes.push(endpoint.location.at.z)
  }
  assert.equal(new Set(outcomes).size, 4)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
