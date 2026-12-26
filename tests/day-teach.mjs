import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Replay } from '../src/day/tape.ts'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  page.on('dialog', async (d) => {
    errors.push(d.message())
    console.error(d.message())
    await d.dismiss()
  })
  const click = (id) => page.locator('#' + id).click()
  const shot = async (id) => {
    await page.waitForTimeout(230)
    await page.screenshot({ path: dir + '/teach-' + id + '.jpg', quality: 94 })
  }
  const take = async (id) => {
    const file = page.waitForEvent('download')
    await click(id)
    return (await file).path()
  }
  const select = (id, opt) => page.selectOption('#' + id, opt)
  const shown = (id) => page.waitForSelector('#' + id)
  await page.goto(pathToFileURL(resolve('dist/Court.html')).href)
  await click('setup')
  await click('qing')
  await select('which', '1')
  await click('example summary')
  await shot('profile')
  await click('demonstrate')
  await shown('showing')
  await select('aimMode', 'reach')
  await shot('begin')
  await page.setViewportSize({ width: 1280, height: 720 })
  await shot('wide')
  assert.ok(await page.evaluate(()=>{
    const row=document.querySelector('#showing').getBoundingClientRect()
    const other=document.querySelector('#guideState').getBoundingClientRect()
    return row.bottom<other.top&&row.right<document.querySelector('#setup').getBoundingClientRect().left
  }))
  assert.ok(await page.evaluate(() => document.elementFromPoint(795, 530)?.id === 'sight'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(160)
  await page.mouse.click(895, 655)
  await page.waitForFunction(() =>
    document.querySelector('#showingState').textContent.startsWith('1/'),
  )
  await shot('attempt')
  await shown('tryLesson:enabled')
  assert.match(await page.innerText('#guideState'), /R holding/)
  await select('motion', 'drop')
  await page.waitForFunction(() =>
    document.querySelector('#showingState').textContent.startsWith('2/'),
  )
  await shown('tryLesson:enabled')
  await shot('keep')
  await click('tryLesson')
  await page.waitForSelector('#practice', { state: 'hidden' })
  await click('inspect')
  await shot('watch')
  await page.waitForFunction(() =>
    document.querySelector('#focus').textContent.includes('Finished 2'),
  )
  await page.waitForFunction(() => document.querySelector('#clock').textContent >= '00:06')
  const replay = new Replay(JSON.parse(await readFile(await take('saveLocal'), 'utf8')))
  const last = replay.at(replay.end)
  assert.ok(last.items[0].location.at.y < 0.08)
  await click('setup')
  await shot('saved')
  const path = await take('save')
  const profiles = JSON.parse(await readFile(path, 'utf8'))
  const steps = profiles[1].lesson
  assert.equal(steps.length, 2)
  assert.equal(steps[0].target.action, 'reach')
  assert.equal(steps[1].move.action, 'release')
  assert.equal(profiles.filter((p) => p.lesson).length, 1)
  assert.deepEqual(steps, replay.tape.cast[1].lesson)
  await click('forget')
  assert.equal(await page.locator('#lessonSteps li').count(), 0)
  await page.setInputFiles('#profileFile', path)
  await select('which', '1')
  await shown('forget')
  await click('preview')
  await page.waitForFunction(() => document.querySelector('#clock').textContent >= '00:07')
  const second = new Replay(JSON.parse(await readFile(await take('saveLocal'), 'utf8')))
  assert.deepEqual(second.at(replay.end).items[0], last.items[0])
  await click('setup')
  await click('demonstrate')
  await shown('showing')
  await select('motion', 'wait')
  await click('redoLesson')
  await page.waitForFunction(() =>
    document.querySelector('#showingState').textContent.startsWith('0/'),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('small')
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('#showing button')].every(
        (b) => b.getBoundingClientRect().right <= innerWidth,
      ),
    ),
  )
  await click('leave')
  await click('setup')
  await shot('small-profile')
  assert.equal(await page.locator('#lessonSteps li').count(), 2)
  assert.deepEqual(errors, [])
  console.log(
    'Demonstrate, keep, watch, save, remove, import, retry, discard · matching release at',
    replay.end,
  )
} finally {
  await browser.close()
}
