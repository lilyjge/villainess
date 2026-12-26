import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { decision } from '../src/day/usage.ts'
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const live = process.argv.includes('--live')
const args = ['-B', '-m', 'host.launcher', '--no-open']
if (!live) args.push('--scratch')
const proc = spawn('.venv/bin/python', args, {
  stdio: ['ignore', 'pipe', 'inherit'],
})
const lines = createInterface({ input: proc.stdout })
const [message] = await once(lines, 'line')
const { url, directory } = live ? { url: message } : JSON.parse(message)
const exit = once(proc, 'exit')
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
  assert.equal(
    (await fetch(url + 'library', { headers: { origin: 'https://example.invalid' } })).status,
    403,
  )
  for (const id of ['..', '../example', '../../other', './first', 'missing-folder', '\0']) {
    assert.equal((await fetch(url + 'playback?id=' + encodeURIComponent(id))).status, 404)
  }
  await click('#setup')
  assert.equal((await (await fetch(url + 'progress')).json()).status, 'idle')
  await page.setInputFiles('#profileFile', 'src/day/qing.json')
  await page.selectOption('#which', '2')
  assert.equal(await page.inputValue('#name'), '掌事姑姑')
  await page.fill('#aim', '到廊下走走。')
  await page.check('#routine')
  assert.match(await page.innerText('#estimate'), /4 model roles and 1 local routine/)
  await page.screenshot({ path: dir + '/roles.jpg' })
  await click('#knowledge summary')
  assert.equal(await page.locator('#familiar :checked').count(), 0)
  await click('#familiar label:first-child')
  await page.selectOption('#favourite', 'Chamber')
  await click('#knownPlaces label:first-child')
  assert.equal(await page.inputValue('#favourite'), '')
  assert.equal(await page.locator('#favourite option[value=Chamber]').count(), 0)
  await page.selectOption('#favourite', 'Moon gate')
  await page.selectOption('#which', '3')
  assert.equal(await page.locator('#familiar :checked').count(), 0)
  await page.selectOption('#which', '2')
  assert.equal(await page.locator('#familiar :checked').count(), 1)
  assert.equal(await page.inputValue('#favourite'), 'Moon gate')
  await page.screenshot({ path: dir + '/prior.jpg' })
  await click('#knowledge summary')
  await click('#placement summary')
  await page.selectOption('#startAt', 'Plum tree')
  const tint = (value) =>
    page.locator('#fabric').evaluate((el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input'))
    }, value)
  await tint('#e89c78')
  const stature = async (n) => page.locator('#bodySize').fill(String(n))
  await stature(94)
  assert.equal(await page.innerText('#measure'), '94% · eyes 150 cm')
  await page.selectOption('#which', '3')
  assert.equal(await page.inputValue('#startAt'), '')
  assert.equal(await page.inputValue('#fabric'), '#ffdc8c')
  assert.equal(await page.inputValue('#bodySize'), '100')
  await page.selectOption('#which', '2')
  assert.equal(await page.inputValue('#startAt'), 'Plum tree')
  assert.equal(await page.inputValue('#fabric'), '#e89c78')
  assert.equal(await page.inputValue('#bodySize'), '94')
  await page.screenshot({ path: dir + '/placement.jpg' })
  await click('#stays summary')
  assert.equal(await page.inputValue('#socialPreference'), '')
  await page.selectOption('#socialPreference', 'company')
  await click('#stays summary')
  await click('#localSpeech summary')
  await page.fill('#greet', '早。\n早安。')
  await page.fill('#acknowledge', '嗯。')
  await page.selectOption('#which', '0')
  assert.equal(await page.inputValue('#greet'), '')
  await page.selectOption('#which', '2')
  assert.equal(await page.inputValue('#acknowledge'), '嗯。')
  const exportCast = page.waitForEvent('download')
  await click('#save')
  const file = await exportCast
  assert.equal(file.suggestedFilename(), 'court.json')
  const cast = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(cast[2].goal, '到廊下走走。')
  assert.equal(cast[2].routine, true)
  assert.equal(cast[2].socialPreference, 'company')
  assert.equal(cast[0].socialPreference, undefined)
  assert.deepEqual(cast[2].localSpeech, { greet: ['早。', '早安。'], acknowledge: ['嗯。'] })
  assert.equal(cast[0].localSpeech, undefined)
  assert.deepEqual(
    cast[2].stays.map((s) => s.place),
    ['Reception room', 'North hall'],
  )
  assert.equal(cast[2].favourite, 'Moon gate')
  assert.equal(cast[1].routine, undefined)
  assert.deepEqual(cast[2].familiar, [0])
  assert.ok(!cast[2].knownPlaces.includes('Chamber') && cast[2].knownPlaces.includes('Moon gate'))
  assert.deepEqual(cast[3].familiar, [])
  assert.deepEqual(cast[4].familiar, [2])
  assert.equal(cast.length, 5)
  assert.equal(cast[2].startAt, 'Plum tree')
  assert.equal(cast[2].fabric, 0xe89c78)
  assert.equal(cast[2].bodyScale, 0.94)
  assert.equal(cast[3].bodyScale, undefined)
  await page.setInputFiles('#profileFile', await file.path())
  await page.selectOption('#which', '2')
  assert.equal(await page.inputValue('#greet'), '早。\n早安。')
  await click('#localSpeech summary')
  assert.equal(await page.inputValue('#bodySize'), '94')
  await click('#resetSize')
  assert.equal(await page.inputValue('#bodySize'), '100')
  assert.ok(await page.isDisabled('#resetSize'))
  await click('#resetFabric')
  assert.equal(await page.inputValue('#fabric'), '#ffa2b1')
  await click('#placement summary')
  await click('#ordinary')
  assert.equal(await page.inputValue('#name'), 'Consort')
  await click('#qing')
  assert.equal(await page.inputValue('#name'), '常在')
  await page.fill('#seconds', live ? '90' : '15')
  await page.fill('#limit', live ? '145' : '11')
  if (!live) {
    const example = JSON.parse(await readFile('src/day/qing.json', 'utf8'))
    example[0].lesson = [
      {
        move: {
          action: 'speak',
          speech: { text: 'Keep this demonstration here.', volume: 'normal' },
        },
      },
    ]
    await page.setInputFiles('#profileFile', {
      name: 'example.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(example)),
    })
    await page.waitForFunction(() =>
      document.querySelector('#lessonSteps').textContent.includes('Keep this demonstration here.'),
    )
    page.on('request', (r) => {
      if (
        r.url() === url + 'start' &&
        /lesson|Keep this demonstration here|Local only\./.test(r.postData() ?? '')
      )
        errors.push('Local demonstration entered the launch request')
    })
    await click('#localSpeech summary')
    await page.fill('#acknowledge', 'Local only.')
    await click('#localSpeech summary')
    assert.match(await page.innerText('#estimate'), /11 calls, 31–54k tokens/)
    await page.fill('#target', '20')
    assert.match(await page.innerText('#estimate'), /Allow about 31k for simultaneous openings/)
    await page.fill('#target', '31')
    assert.doesNotMatch(await page.innerText('#estimate'), /miss their first turn/)
    await page.fill('#target', '')
  }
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
  assert.equal(status.spec.residents[0].localSpeech, undefined)
  assert.equal(data.cast[0].localSpeech, undefined)
  assert.equal(status.spec.residents[0].lesson, undefined)
  assert.equal(data.cast[0].lesson, undefined)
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
    await click('#placement summary')
    await page.selectOption('#startAt', 'Storage')
    await stature(106)
    await click('#stays summary')
    await page.selectOption('#socialPreference', 'quiet')
    await click('#stays summary')
    await click('#knowledge summary')
    await page.selectOption('#favourite', 'Back')
    await click('#knowledge summary')
    await tint('#bdffff')
    await click('#placement summary')
    assert(!(await page.isChecked('#compact')))
    await page.check('#compact')
    await page.check('#routine')
    await page.selectOption('#which', '1')
    assert(!(await page.isChecked('#routine')))
    await page.check('#routine')
    assert.match(await page.innerText('#estimate'), /All residents/)
    assert.equal(await page.isDisabled('#begin'), true)
    await page.selectOption('#which', '0')
    await page.uncheck('#routine')
    assert.equal(await page.isDisabled('#begin'), false)
    assert.match(await page.innerText('#estimate'), /1 model role and 1 local routine/)
    await page.fill('#target', '10')
    assert.match(await page.innerText('#estimate'), /5,900 tokens/)
    assert.doesNotMatch(await page.innerText('#estimate'), /miss their first turn/)
    assert.match(await page.innerText('#estimate'), /full histories/)
    await click('#rehearse')
    await page.waitForFunction(() => document.title === 'Workroom test', null, { timeout: 30000 })
    await page.waitForSelector('#download:visible', { timeout: 35000 })
    const next = await (await fetch(url + 'progress?after=999999')).json()
    assert.notEqual(next.id, status.id)
    assert.equal(next.status, 'finished')
    assert(next.spec.compact)
    assert.equal(next.spec.targetTokens, 10000)
    assert.equal(next.usage.reservedTokens, decision.high)
    assert.equal(next.usage.tokens, 0)
    assert.equal(next.message, 'Token target reached')
    assert(!status.spec.compact)
    assert.deepEqual(await readdir(directory + '/' + next.id + '/private'), [])
    assert.equal(
      (await readdir(directory + '/' + status.id + '/private')).filter((f) =>
        f.endsWith('.sqlite3'),
      ).length,
      5,
    )
    assert.equal(next.spec.residents[0].knownPlaces.length, 2)
    assert.equal(next.spec.residents[0].socialPreference, 'quiet')
    assert.equal(next.spec.residents[1].socialPreference, undefined)
    assert.equal(next.spec.setting.room.floor.left, 9)
    assert.equal(next.spec.residents[0].fabric, 0xbdffff)
    assert.equal(next.spec.residents[0].bodyScale, 1.06)
    assert.equal(next.spec.residents[0].startAt, 'Storage')
    const saved = JSON.parse(await readFile(directory + '/' + next.id + '/day.json', 'utf8'))
    assert.equal(saved.cast[1].routine, true)
    assert.equal(saved.cast[0].routine, undefined)
    assert.deepEqual(
      saved.usage.residents.map((r) => r.seat),
      [0],
    )
    assert.ok(saved.turns.some((t) => t.seat === 1 && t.result.status === 'finished'))
    assert.equal(saved.usage.targetTokens, 10000)
    assert.equal(saved.usage.reservedTokens, decision.high)
    assert.equal(saved.frames[0].people[0].x, 10)
    assert.equal(saved.frames[0].people[0].fabric, 0xbdffff)
    assert.equal(saved.frames[0].people[0].bodyScale, 1.06)
    assert.equal(saved.cast[0].bodyScale, 1.06)
    assert.equal(saved.cast[0].startAt, 'Storage')
    assert.equal(saved.cast[0].favourite, 'Back')
    assert.equal(saved.turns.find((t) => t.seat === 0).routeReason, 'preferred')
    assert(!saved.cast[0].knownPlaces.includes('Storage'))
    assert.equal(next.usage.model, 'recorded')
    const entries = await (await fetch(url + 'library')).json()
    const previous = entries.find((e) => e.id === status.id)
    assert.equal(previous.agents, false)
    assert.equal(previous.attempts, 0)
    assert.equal(previous.first, '常在')
    assert.equal(entries.find((e) => e.id === next.id).title, 'Workroom test')
    assert.ok(!JSON.stringify(entries).includes('到廊下走走'))
    await click('#open')
    await page.waitForSelector('#savedDays button')
    await page.screenshot({ path: dir + '/library.jpg' })
    await click('#savedRehearsals')
    await page.setViewportSize({ width: 382, height: 740 })
    await page.screenshot({ path: dir + '/past.jpg' })
    await click('#savedDays [data-id="' + status.id + '"]')
    await page.waitForSelector('#library', { state: 'hidden' })
    assert.equal(await page.title(), 'A day at court')
    assert.equal((await page.locator('#people button').first().innerText()).trim(), '常在')
    assert.match(await page.locator('#mode').innerText(), /Rehearsal/i)
    const past = page.waitForEvent('download')
    await click('#download')
    assert.deepEqual(JSON.parse(await readFile(await (await past).path(), 'utf8')), data)
    const preserved = await (await fetch(url + 'progress?after=999999')).json()
    assert.equal(preserved.id, next.id)
    assert.equal(preserved.usage.attempts, next.usage.attempts)
    if (process.argv.includes('--saved')) {
      const agent = entries.find((r) => r.agents)
      assert.ok(agent)
      await click('#open')
      const row = page.locator('#savedDays button').first()
      assert.equal(await row.getAttribute('data-id'), agent.id)
      await row.click()
      await page.waitForSelector('#library', { state: 'hidden' })
      assert.match(await page.locator('#mode').innerText(), /Agent replay/i)
      assert.equal(await page.locator('#auto').getAttribute('aria-pressed'), 'true')
      await click('#setup')
      assert.match(
        await page.locator('#cost').innerText(),
        new RegExp(agent.attempts + ' recorded requests'),
      )
      const after = await (await fetch(url + 'progress?after=999999')).json()
      assert.equal(after.id, next.id)
      assert.equal(after.usage.attempts, next.usage.attempts)
    }
    await page.setViewportSize({ width: 1366, height: 820 })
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
  // Uvicorn restores the original handler on shutdown. SIGINT lets
  // Python unwind the temporary directory before the test returns.
  proc.kill('SIGINT')
  assert.deepEqual(await exit, [0, null])
  if (!live) await assert.rejects(readdir(directory), { code: 'ENOENT' })
}
