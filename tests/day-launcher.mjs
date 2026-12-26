import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const proc = spawn('.venv/bin/python', ['-B', '-m', 'host.launcher', '--no-open'], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
const lines = createInterface({ input: proc.stdout })
const [url] = await once(lines, 'line')
lines.on('line', (line) => {
  if (line.startsWith('Session stopped:')) console.error(line)
})
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  assert.match(url, /^http:\/\/127\.0\.0\.1:/)
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('dialog', async (d) => {
    errors.push(d.message())
    await d.dismiss()
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith(url))
      errors.push('unexpected external request')
  })
  const click = (s) => page.locator(s).click({ timeout: 5000 })
  await page.goto(url)
  assert.equal((await fetch(url + 'start', { method: 'POST', body: '{}' })).status, 403)
  await click('#setup')
  assert.equal((await (await fetch(url + 'progress')).json()).status, 'idle')
  await page.setInputFiles('#profileFile', 'src/day/qing.json')
  await page.selectOption('#which', '2')
  assert.equal(await page.inputValue('#name'), '掌事姑姑')
  await page.fill('#aim', '到廊下走走。')
  await click('#knowledge summary')
  assert.equal(await page.locator('#familiar :checked').count(), 0)
  await click('#familiar label:first-child')
  await click('#knownPlaces label:first-child')
  await page.selectOption('#which', '3')
  assert.equal(await page.locator('#familiar :checked').count(), 0)
  await page.selectOption('#which', '2')
  assert.equal(await page.locator('#familiar :checked').count(), 1)
  await page.screenshot({ path: dir + '/prior.jpg' })
  await click('#knowledge summary')
  const exportCast = page.waitForEvent('download')
  await click('#save')
  const file = await exportCast
  assert.equal(file.suggestedFilename(), 'court.json')
  const cast = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(cast[2].goal, '到廊下走走。')
  assert.deepEqual(cast[2].familiar, [0])
  assert.ok(!cast[2].knownPlaces.includes('Chamber') && cast[2].knownPlaces.includes('Moon gate'))
  assert.deepEqual(cast[3].familiar, [])
  assert.deepEqual(cast[4].familiar, [2])
  assert.equal(cast.length, 5)
  await click('#ordinary')
  assert.equal(await page.inputValue('#name'), 'Consort')
  await click('#qing')
  assert.equal(await page.inputValue('#name'), '常在')
  const live = process.argv.includes('--live')
  await page.fill('#seconds', live ? '90' : '15')
  await page.fill('#limit', live ? '145' : '11')
  await page.screenshot({ path: dir + '/launcher.jpg' })
  await click(live ? '#begin' : '#rehearse')
  await page.waitForSelector('#seek:visible', { timeout: 45000 })
  await click('#people button:nth-child(2)')
  await click('#inspect')
  await page.waitForFunction(() => document.querySelector('#seek').max > 180, null, {
    timeout: 45000,
  })
  await page.screenshot({ path: dir + '/stream.jpg' })
  if (process.argv.includes('--stop')) await click('#stop')
  await page.waitForSelector('#download:visible', { timeout: live ? 480000 : 70000 })
  const status = await (await fetch(url + 'progress?after=999999')).json()
  console.log(status.id, status.status, status.message, status.usage)
  assert.equal(status.status, 'finished')
  assert.ok(status.usage.attempts <= status.spec.limit)
  if (!live)
    assert.equal(
      status.message,
      process.argv.includes('--stop') ? 'Stopped by spectator' : 'Run request limit reached',
    )
  assert.equal((await fetch(url + 'recording?id=earlier')).status, 404)
  const download = page.waitForEvent('download')
  await click('#download')
  const recording = await download
  assert.equal(recording.suggestedFilename(), 'day.json')
  const data = JSON.parse(await readFile(await recording.path(), 'utf8'))
  assert.equal(data.usage.attempts, status.usage.attempts)
  assert.equal(data.cast[0].role, '常在')
  assert.deepEqual(data.cast[0].familiar, [1])
  // A page refresh reattaches to the same session, without dispatching a call.
  await page.reload()
  await page.waitForSelector('#download:visible')
  assert.equal((await (await fetch(url + 'progress?after=999999')).json()).id, status.id)
  if (!live && !process.argv.includes('--stop')) {
    await click('#setup')
    await page.setInputFiles('#layoutFile', 'tests/fixtures/workroom.json')
    await page.waitForFunction(() =>
      document.querySelector('#layoutName').textContent.includes('Workroom'),
    )
    await page.setInputFiles('#profileFile', 'tests/fixtures/workers.json')
    await page.waitForFunction(() => document.querySelector('#name').value === 'Visitor')
    assert.equal(await page.inputValue('#count'), '2')
    await click('#rehearse')
    await page.waitForFunction(() => document.title === 'Workroom test', null, { timeout: 30000 })
    await page.waitForSelector('#download:visible', { timeout: 35000 })
    const next = await (await fetch(url + 'progress?after=999999')).json()
    assert.notEqual(next.id, status.id)
    assert.equal(next.status, 'finished')
    assert.equal(next.spec.residents[0].knownPlaces.length, 2)
    assert.equal(next.spec.setting.room.floor.left, 9)
    assert.equal(next.usage.model, 'recorded')
    await page.reload()
    await page.waitForSelector('#download:visible')
    await click('#setup')
    assert.match(await page.locator('#layoutName').innerText(), /Workroom/)
    await click('#ordinary')
    assert.equal(await page.locator('#layoutName').innerText(), 'Palace layout')
  }
  assert.deepEqual(errors, [])
  console.log('Verified session and local download.')
} finally {
  await browser.close()
  proc.kill('SIGTERM')
}
