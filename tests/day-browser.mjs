import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
import { cast, court } from '../src/day/room.ts'
import { World } from '../src/world/world.ts'
import { populate } from '../src/content/setting.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    offline: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 300))
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  const click = (s) => page.locator(s).click({ timeout: 3500 })
  const shot = async (name) => {
    await page.waitForTimeout(600)
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 })
  }
  const ready = async (path) => {
    await page.goto(pathToFileURL(resolve(path)).href)
    await page.waitForSelector('main:not([hidden])', { timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('#clock').value !== '00:00', null, {
      timeout: 6000,
    })
    await click('#play')
  }
  await ready('dist/Court.html')
  await shot('court')
  await page.keyboard.press('f')
  assert.equal(await page.getAttribute('#first', 'aria-pressed'), 'true')
  await shot('first-court')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.getAttribute('#people button:nth-child(2)', 'aria-pressed'), 'true')
  assert.equal(await page.isVisible('#sight'), true)
  await shot('first-hands')
  await page.keyboard.press('h')
  assert.equal(await page.isVisible('#sight'), true)
  await page.keyboard.press('h')
  await page.keyboard.press('ArrowLeft')
  await click('[data-shot=gallery]')
  assert.equal(await page.isVisible('#sight'), false)
  await page.waitForTimeout(850)
  await page.mouse.click(1440 * 0.43, 900 * 0.58)
  assert.equal(await page.locator('[data-shot=figure]').getAttribute('aria-pressed'), 'true')
  await click('[data-shot=estate]')
  await page.waitForTimeout(550)
  await shot('estate')
  await click('[data-shot=figure]')
  await shot('follow')
  await click('[data-shot=portrait]')
  await shot('face')
  await click('#people button:nth-child(2)')
  await click('#inspect')
  await page.waitForFunction(
    () => document.querySelector('#sourceLabel').textContent === 'Scripted example',
  )
  await click('#sourceLabel')
  assert.match(await page.innerText('#sourceDetail'), /pickup.*preset/)
  assert.match(await page.innerText('#goalLabel'), /inactive/i)
  await shot('source-preset')
  await click('#sourceLabel')
  await shot('eyes')
  assert.match(await page.locator('#eye').getAttribute('src'), /^data:image\/png/)
  await click('#setup')
  await shot('settings')
  await click('#qing')
  await click('#knowledge summary')
  assert.equal(await page.inputValue('#callWords'), '常在')
  await page.fill('#callWords', '常在，Senior clerk')
  await click('#knowledge summary')
  await click('#stays summary')
  assert.equal(await page.locator('#stayRows > div').count(), 2)
  assert.equal(await page.isChecked('#joinWalks'), false)
  await page.check('#joinWalks')
  await page.getByLabel('Plum tree · Stay (s)').fill('26')
  await page.getByLabel('Plum tree · Revisit after (s)').fill('')
  await page.selectOption('#addStay', 'Gallery')
  await page.getByLabel('Gallery · Stay (s)').fill('12')
  await page.getByLabel('Gallery · Revisit after (s)').fill('65')
  await page.selectOption('#which', '2')
  assert.equal(await page.getByLabel('Chamber · Stay (s)').inputValue(), '12')
  assert.equal(await page.isChecked('#joinWalks'), false)
  await page.selectOption('#which', '0')
  await shot('stays')
  assert.equal(await page.getByLabel('Plum tree · Stay (s)').inputValue(), '26')
  const download = page.waitForEvent('download')
  await click('#save')
  const saved = JSON.parse(await readFile(await (await download).path(), 'utf-8'))
  assert.deepEqual(saved[0].callWords, ['常在', 'Senior clerk'])
  assert.deepEqual(saved[1].callWords, ['近身宫女'])
  assert.equal(saved[0].joinWalks, true)
  assert.equal(saved[1].joinWalks, true)
  assert.deepEqual(saved[0].stays.slice(1), [
    { place: 'Plum tree', seconds: 26 },
    { place: 'Gallery', seconds: 12, againAfter: 65 },
  ])
  await page.getByRole('button', { name: 'Remove visit to Gallery' }).click()
  assert.equal(await page.locator('#stayRows > div').count(), 2)
  await click('#stays summary')
  await click('#knowledge summary')
  await page.selectOption('#which', '1')
  assert.equal(await page.inputValue('#callWords'), '近身宫女')
  await page.selectOption('#which', '0')
  assert.equal(await page.inputValue('#callWords'), '常在, Senior clerk')
  await click('#knowledge summary')
  await page.fill('#count', '3')
  await page.fill('#aim', '在院里散心。')
  await click('#preview')
  assert.match(await page.locator('#mode').innerText(), /preview.*No calls/i)
  assert.equal(await page.locator('#people button').count(), 3)
  assert.equal(await page.locator('#role').innerText(), '常在')
  assert.equal(await page.locator('#goal').innerText(), '在院里散心。')
  await page.keyboard.press('r')
  assert.equal(await page.locator('#people button').count(), 3)
  await page.waitForFunction(
    () => document.querySelector('#sourceLabel').textContent === 'Local rules',
  )
  await shot('movement')
  await click('#setup')
  await page.setInputFiles('#layoutFile', 'tests/fixtures/workroom.json')
  await page.waitForFunction(() =>
    document.querySelector('#layoutName').textContent.includes('Workroom'),
  )
  await page.setInputFiles('#profileFile', 'tests/fixtures/workers.json')
  await page.waitForFunction(() => document.querySelector('#name').value === 'Visitor')
  assert.equal(await page.inputValue('#callWords'), '')
  await click('#preview')
  assert.equal(await page.title(), room.title)
  assert.equal(await page.locator('#people button').count(), 2)
  await click('#setup')
  await click('#ordinary')
  await click('#preview')
  await click('[data-shot=portrait]')
  await click('#people button:nth-child(2)')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  const dockFits = () =>
    page.locator('#dock').evaluate((el) => {
      const bounds = el.getBoundingClientRect()
      return bounds.x >= 0 && bounds.right <= window.innerWidth && el.scrollWidth <= el.clientWidth
    })
  assert.ok(await dockFits(), 'dock exceeds viewport')
  await click('#first')
  await shot('first-phone')
  assert(!(await page.isVisible('#inspector')))
  await page.setViewportSize({ width: 345, height: 781 })
  assert.ok(await dockFits(), 'narrow phone dock exceeds viewport')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press('f')
  await page.keyboard.press('a')
  assert.equal(await page.getAttribute('#auto', 'aria-pressed'), 'true')
  await page.keyboard.press('r')
  assert.equal(await page.getAttribute('#auto', 'aria-pressed'), 'true')
  // Restore the inspector for evidence checks on later recordings.
  if (!(await page.isVisible('#inspector'))) await click('#inspect')
  await click('[data-shot=portrait]')
  assert.equal(await page.getAttribute('#auto', 'aria-pressed'), 'false')
  await page.setViewportSize({ width: 1440, height: 900 })
  // Synthetic saved evidence exercises date, speaker, ownership and seat
  // boundaries without changing or adding to anyone's actual recording.
  const world = new World(court(cast.slice(0, 2)).setup)
  const first = structuredClone(world.state)
  world.advance(100)
  const recording = {
    version: 1,
    cast: cast.slice(0, 2),
    frames: [first, world.state],
    usage: { model: 'recorded' },
    turns: [
      {
        seat: 0,
        tick: 70,
        opened: 60,
        earlierImage: { tick: 20, png: await page.locator('#eye').getAttribute('src') },
        image: { tick: 60, png: await page.locator('#eye').getAttribute('src') },
        action: { action: 'sequence', sequence: [{ action: 'place' }, { action: 'turn' }] },
        result: { status: 'finished' },
        belief: {
          ref: 'belief:2',
          about: 'another person',
          claim: 'The visitor may be checking.',
          confidence: 'possible',
          revises: 'belief:1',
          basis: 'sense:14',
          origin: { kind: 'hearing', tick: 54 },
        },
        focus: [
          {
            kind: 'sight',
            ref: 'frame:1',
            reason: 'view',
            tick: 0,
            picture: await page.locator('#eye').getAttribute('src'),
          },
          {
            kind: 'belief',
            ref: 'belief:1',
            about: 'another person',
            claim: 'The visitor knows.',
            confidence: 'likely',
            revises: null,
            tick: 25,
            origin: { kind: 'hearing', speaker: 'Visitor', tick: 6 },
            reason: 'cue',
          },
          {
            kind: 'output',
            words: 'Where can I set this down?',
            tick: 3,
            reason: 'topic',
            ref: 'turn:1',
          },
          {
            kind: 'hearing',
            speaker: 'Visitor',
            words: 'The kiln has cooled.',
            tick: 6,
            reason: 'adjacent',
          },
          {
            kind: 'note',
            state: 'paused',
            aim: 'Sort tools',
            text: '',
            tick: 36,
            origin: { kind: 'goal' },
            reason: 'maintained',
          },
        ],
        prediction: {
          hand: 'right',
          expected: 'empty',
          felt: 'empty',
          comparison: 'unexpected',
          receiving: { hand: 'left', expected: 'loaded', felt: 'empty' },
        },
        dialogue: [{ tick: 54, words: 'Is the kiln cool?' }],
      },
    ],
  }
  await page.setInputFiles('#file', {
    name: 'day.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(recording)),
  })
  await page.waitForFunction(
    () => document.querySelector('#focus').textContent.includes('kiln'),
    null,
    { timeout: 6000 },
  )
  const focus = await page.locator('#focus').innerText()
  for (const text of [
    'Visitor',
    'Sort tools',
    'Impression · likely',
    'I said · Where can I set this down?',
    'Heard soon afterward · Visitor · The kiln has cooled.',
    'Inspected an earlier, similar view',
    'The visitor knows.',
    '0.67 s before the latest view',
    'paused',
    'Comparison · unexpected',
    'right hand · expected empty · felt empty',
    'left hand · expected loaded · felt empty',
    'Is the kiln cool?',
    'place → turn',
  ])
    assert.ok(focus.includes(text), text)
  assert.equal(await page.locator('#hands').innerText(), 'Empty hands')
  assert.match(await page.locator('#notes').innerText(), /possible.*may be checking/)
  assert.equal(await page.locator('#focus img').count(), 2)
  await page
    .locator('#focus img')
    .evaluateAll((images) => Promise.all(images.map((i) => i.decode())))
  await shot('focus')
  await click('#people button:nth-child(2)')
  await page.waitForFunction(() => !document.querySelector('#focus').textContent)
  await page.locator('#seek').evaluate((el) => {
    el.value = 69
    el.dispatchEvent(new Event('input'))
  })
  await click('#people button:first-child')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#focus').innerText(), '')
  assert.doesNotMatch(await page.locator('#notes').innerText(), /checking/)
  const workshop = new World(populate(room, workers).setup)
  const setup = structuredClone(workshop.state)
  workshop.advance(60)
  await page.setInputFiles('#file', {
    name: 'day.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        title: room.title,
        cast: workers,
        frames: [setup, workshop.state],
        turns: [],
        usage: { model: 'recorded' },
      }),
    ),
  })
  await page.waitForFunction((t) => document.title === t, room.title, { timeout: 6000 })
  await click('#close')
  await page.keyboard.press('4')
  assert.equal(await page.locator('[data-shot=estate]').isVisible(), false)
  await shot('workroom')
  await click('#local')
  assert.equal(await page.locator('[data-shot=estate]').isVisible(), true)
  assert.equal(await page.title(), 'A day at court')
  if (process.argv[2]) {
    await ready(process.argv[2])
    assert.equal(await page.locator('#auto').getAttribute('aria-pressed'), 'true')
    const seek = (t) =>
      page.locator('#seek').evaluate((el, t) => {
        el.value = t
        el.dispatchEvent(new Event('input'))
      }, t)
    await click('#people button:nth-child(2)')
    await click('#inspect')
    await click('#auto')
    await seek(266)
    await page.waitForFunction(
      () =>
        document.querySelector('#people button:nth-child(2)').getAttribute('aria-pressed') ===
        'true',
    )
    assert.equal(await page.innerText('#sourceLabel'), 'Model recording')
    assert.equal((await page.innerText('#goalLabel')).toLowerCase(), 'private goal')
    await click('#sourceLabel')
    await shot('source-model')
    await click('#sourceLabel')
    await shot('automatic')
    await page.mouse.move(655, 400)
    await page.mouse.wheel(0, 48)
    await page.waitForFunction(
      () => document.querySelector('#auto').getAttribute('aria-pressed') === 'false',
    )
    await click('[data-shot=figure]')
    await seek(1100)
    await shot('replay')
    const carrying = await page.locator('#hands').innerText()
    await seek(2800)
    await shot('delivered')
    await seek(1100)
    await page.waitForTimeout(100)
    assert.equal(await page.locator('#hands').innerText(), carrying)
    await click('#log')
    await shot('journal')
    const remark = page.locator('#entries > [data-kind]:not([data-kind=contact])').first()
    await remark.click()
    const listeners = page.locator('#earshot button')
    assert.equal(await listeners.count(), 4)
    assert.equal(await page.locator('#earshot button[data-delivery=none]').count(), 1)
    await shot('audience')
    const who = await listeners.first().locator('b').innerText()
    const start = Number(await remark.getAttribute('data-tick'))
    await listeners.first().click()
    assert.equal(await page.locator('#people [aria-pressed=true]').innerText(), who)
    assert.equal(await page.locator('#journal').isVisible(), false)
    await click('#first')
    await seek(start)
    await page.waitForFunction(() => document.querySelector('#voices').textContent === '')
    await seek(start + 1)
    await page.waitForSelector('#voices .heard')
    await shot('first-heard')
    await click('#people button:nth-child(3)')
    await page.waitForFunction(() => document.querySelector('#voices').textContent === '')
    await shot('first-unheard')
    assert.equal(await page.isVisible('#sight'), true)
    await page.keyboard.press('r')
    assert.equal(await page.isVisible('#sight'), true)
    assert.equal(await page.getAttribute('#people button:nth-child(3)', 'aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    assert.equal(await page.isVisible('#sight'), false)
    await click('#log')
    await page.fill('#filter', 'folded fan')
    const pickup = page.locator('#entries [data-kind=contact]').first()
    if (await pickup.count()) {
      const expected = await pickup.getAttribute('data-tick')
      await pickup.click()
      await page.waitForFunction((t) => document.querySelector('#seek').value === t, expected)
      await click('#inspect')
      await page.waitForFunction(() =>
        document.querySelector('#hands').textContent.includes('folded fan'),
      )
      await shot('picked')
      await seek(Number(expected) - 1)
      await page.waitForFunction(
        () => !document.querySelector('#hands').textContent.includes('folded fan'),
      )
    }
    await click('#setup')
    assert.equal(
      await page.inputValue('#name'),
      await page.locator('#people button[aria-pressed=true]').innerText(),
    )
    if (await page.locator('#spend').isVisible()) {
      await click('#spend summary')
      const summary = await page.locator('#cost').innerText()
      const calls = Number(summary.match(/(\d+) recorded requests/)[1])
      const total = await page
        .locator('#spend tbody tr')
        .evaluateAll((rows) => rows.reduce((sum, row) => sum + Number(row.cells[1].textContent), 0))
      assert.equal(total, calls)
      await shot('usage')
    }
    await page.keyboard.press('Escape')
    await click('#local')
    assert.equal(await page.locator('#seek').isVisible(), false)
  }
  assert.deepEqual(errors, [])
  console.log('Day viewer checked offline.')
} finally {
  await browser.close()
}
