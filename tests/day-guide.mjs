import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { walkingLimits } from '../src/core/walking.ts'
import { hz } from '../src/world/types.ts'
import { Replay } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'
import { audience } from '../src/day/audience.ts'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('dialog', async (d) => {
    errors.push(d.message())
    console.error(d.message())
    await d.dismiss()
  })
  const click = (selector) => page.locator(selector).click()
  const shot = async (name) => {
    await page.waitForTimeout(235)
    await page.screenshot({ path: dir + '/guide-' + name + '.jpg', quality: 95 })
  }
  const key = (k) => page.keyboard.press(k)
  const select = (id, v) => page.selectOption('#' + id, v)
  const visible = (id, on = true) =>
    page.waitForSelector('#' + id, { state: on ? 'visible' : 'hidden' })
  const save = async () => {
    const download = page.waitForEvent('download')
    await click('#saveLocal')
    const file = await download
    assert.equal(file.suggestedFilename(), 'day.json')
    return JSON.parse(await readFile(await file.path(), 'utf8'))
  }
  await page.goto(pathToFileURL(resolve('dist/Court.html')).href)
  await visible('guide')
  // Start at a real handle, use both of its positions from the resident's
  // camera, then walk through the opening and look at the resulting tape.
  if (!process.argv.includes('--delivery')) {
    await click('#setup')
    await page.fill('#count', '1')
    await click('#placement > summary')
    await select('startAt', 'Chamber · right screen')
    await click('#asRole')
    await visible('practice')
    await select('aimMode', 'close')
    await select('handSide', 'right')
    await shot('at-handle')
    const seen = async (text) =>
      page.waitForFunction(
        (t) => document.getElementById('guideState').textContent.startsWith(t),
        text,
      )
    await page.mouse.click(1180, 452)
    await seen('closed')
    await shot('closed')
    await seen('standing')
    await select('aimMode', 'open')
    await page.mouse.click(696, 512)
    await seen('opened')
    await shot('opened')
    await seen('standing')
    const door = await save()
    const events = entries(door).filter((e) => e.kind === 'contact')
    assert.deepEqual(
      events.map((e) => e.words),
      ['Closed screen', 'Opened screen'],
    )
    const doorTape = new Replay(door)
    const index = doorTape
      .at(events[0].tick)
      .panels.findIndex((p, i) => p.z !== door.frames[0].panels[i].z)
    assert.ok(index >= 0)
    for (const e of events) {
      const leaf = doorTape.at(e.tick).panels[index]
      assert.equal(leaf.z, e === events[0] ? leaf.rail.closed : leaf.rail.opened)
      assert.notEqual(doorTape.at(e.tick - 1).panels[index].z, leaf.z)
    }
    const position = (tape) => tape.frames.at(-1).people[0]
    const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
    const first = position(door)
    await visible('centerEyes')
    assert.match(await page.innerText('#centerEyes'), /↖/)
    await key('c')
    await visible('centerEyes', false)
    // Aiming at the pull leaves the gaze to the right and the body
    // oblique to the jamb. Face the opening before walking straight.
    await key('q')
    await page.waitForTimeout(360)
    await shot('through')
    await page.keyboard.down('w')
    await page.waitForTimeout(1830)
    await page.keyboard.up('w')
    const end = await save()
    await page.waitForTimeout(550)
    const stopped = await save()
    console.log(
      'Screens, walk and stop',
      events.map((e) => e.tick),
      d(first, position(end)),
    )
    assert.ok(d(first, position(end)) > 1.18)
    // A released key lets the walker brake. The first downloaded frame
    // may already lie partway through the stop.
    const v = position(end).velocity
    const speed = Math.hypot(v.x, v.z)
    let expected = 0
    for (let u = speed - walkingLimits.halt / hz; u > 0; u -= walkingLimits.halt / hz)
      expected += u / hz
    assert.ok(Math.abs(d(position(end), position(stopped)) - expected) < 1e-5)
    assert.deepEqual(position(stopped).velocity, { x: 0, z: 0 })
    // Reverse toward the threshold and return by the movement menu.
    await key('Shift+s')
    await page.waitForTimeout(1250)
    const reversed = position(await save())
    assert.ok(Math.abs(d(reversed, position(stopped)) - 0.36) < 1e-6)
    assert.equal(reversed.yaw, position(stopped).yaw)
    await select('motion', 'step-forward')
    await page.waitForTimeout(1250)
    const returned = position(await save())
    assert.ok(d(returned, position(stopped)) < 1e-6)
    assert.equal(returned.yaw, reversed.yaw)
    await page.keyboard.down('q')
    await page.waitForTimeout(500)
    await key('Enter')
    await visible('say')
    await page.keyboard.type('wasd QWE')
    await page.keyboard.up('q')
    const typed = await save()
    assert.ok(Math.abs(position(typed).yaw - position(end).yaw) > 0.65)
    assert.equal(d(position(typed), returned), 0)
    assert.equal(await page.inputValue('#say'), 'wasd QWE')
    assert.equal(position(typed).active, null)
    await page.reload()
    await visible('guide')

    // Follow the detail on the gold robe through the turn at the start.
    await click('#setup')
    await click('#qing')
    await click('#asRole')
    await visible('practice')
    await key('Space')
    await select('aimMode', 'follow')
    const beside = process.argv.includes('--beside')
    if (beside) await select('followGap', 'beside')
    await shot('follow-start')
    await page.mouse.click(770, 470)
    await seen('follow')
    await key('Space')
    await page.waitForFunction(() => document.getElementById('clock').textContent === '00:02')
    await key('Space')
    await shot('follow-mid')
    const followed = await save()
    const last = followed.frames.at(-1)
    assert.equal(last.people[0].active?.command.follow, beside ? 1.08 : 1.2)
    assert.equal(!!last.people[0].active?.command.alongside, beside)
    assert.ok(last.people[0].z < -1.4)
    assert.ok(followed.turns.some((t) => t.action?.action === 'follow'))
    await page.setInputFiles('#file', {
      name: 'day.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(followed)),
    })
    await visible('log')
    assert.match(await page.innerText('#mode'), /Local replay/i)
    await page.reload()
    await visible('guide')
  }
  await click('#setup')
  await click('#qing')
  await select('which', '1')
  await click('#asRole')
  await visible('practice')
  await click('#play')
  assert.equal(await page.locator('#sight').isVisible(), true)
  assert.equal(await page.getAttribute('#people button:nth-child(2)', 'aria-pressed'), 'true')
  await select('aimMode', 'reach')
  await shot('fan')
  await page.mouse.click(890, 655)
  await key('Enter')
  await visible('say')
  await page.fill('#say', 'Hello, hello. 你好。')
  await key('Enter')
  await visible('say', false)
  await key('Enter')
  await visible('say')
  await page.keyboard.type('fragile 1234')
  assert.equal(await page.inputValue('#say'), 'fragile 1234')
  await key('Escape')
  await visible('say', false)
  await select('motion', 'nod')
  await select('motion', 'smile')
  await click('#play')
  await page.waitForFunction(() => document.querySelector('#clock').textContent >= '00:04')
  await shot('after')
  const long = process.argv.includes('--delivery')
  if (!long) {
    // An empty selected hand doesn't change which hand carries the item.
    await select('handSide', 'left')
    await select('motion', 'switch')
    await select('handSide', 'right')
    await page.waitForFunction(() => document.querySelector('#handSide').value === 'left')
    assert.match(await page.innerText('#guideState'), /moved to left hand · L holding · R free/)
    await shot('change')
    await page.waitForFunction(() =>
      document.querySelector('#guideState').textContent.startsWith('standing'),
    )
    await select('motion', 'switch')
    await page.waitForFunction(() => document.querySelector('#handSide').value === 'right')
    assert.match(await page.innerText('#guideState'), /moved to right hand · L free · R holding/)
  }
  if (long) {
    await select('motion', 'go:Chamber desk')
    await click('#speed')
    await page.waitForFunction(
      () => document.querySelector('#clock').textContent >= '00:19',
      null,
      { timeout: 20000 },
    )
    await select('aimMode', 'place')
    await shot('desk')
    await page.mouse.click(825, 603)
    await page.waitForFunction(() => document.querySelector('#clock').textContent >= '00:23')
    await shot('placed')
  }
  await key('ArrowRight')
  await shot('switched')
  await key('g')
  await visible('practice', false)
  const tape = await save()
  assert.equal(tape.local, true)
  assert.equal(tape.turns.find((t) => t.speech)?.speech.text, 'Hello, hello. 你好。')
  const replay = new Replay(tape)
  assert.ok(replay.end >= 240)
  assert.equal(tape.usage.attempts, 0)
  const grab = entries(tape).find((e) => e.kind === 'contact')
  assert.ok(grab, JSON.stringify(tape.turns))
  assert.equal(grab.seat, 1)
  assert.match(grab.words, /Picked up/)
  assert.equal(replay.at(grab.tick).items[0].location.owner, tape.frames[0].people[1].id)
  assert.ok('at' in replay.at(grab.tick - 1).items[0].location)
  if (!long) {
    const shifts = entries(tape).filter((e) => e.words.startsWith('Moved to'))
    assert.equal(shifts.length, 2)
    for (const [i, e] of shifts.entries()) {
      const name = i ? 'right' : 'left'
      assert.equal(e.seat, 1)
      assert.equal(e.words, 'Moved to ' + name + ' hand · ' + tape.frames[0].items[0].label)
      assert.equal(replay.at(e.tick - 1).items[0].location.hand, i ? 'left' : 'right')
      assert.deepEqual(replay.at(e.tick).items[0].location, {
        owner: tape.frames[0].people[1].id,
        hand: name,
      })
    }
  }
  if (long) {
    const placed = entries(tape).find((e) => e.words.startsWith('Set down'))
    assert.ok(placed, JSON.stringify(tape.frames.at(-1).people[1]).slice(0, 600))
    const location = replay.at(placed.tick).items[0].location
    assert.ok('at' in location && location.at.x < -4, JSON.stringify(location))
    console.log('Local chamber delivery', grab.tick, placed.tick, location)
    await click('#speed')
  }
  const words = entries(tape).find((e) => e.kind === 'normal')
  assert.equal(words.seat, 1)
  assert.equal(audience(tape, words).length, 4)
  assert.ok(tape.turns.filter((t) => t.action?.action === 'nod').length)
  await page.setInputFiles('#file', {
    name: 'day.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(tape)),
  })
  await visible('log')
  await visible('guide', false)
  assert.match(await page.innerText('#mode'), /Local replay/i)
  await click('#log')
  await click('#entries [data-kind=normal]')
  await visible('earshot')
  await shot('replay')
  await click('#closeLog')
  await click('#local')
  await click('#setup')
  await page.setInputFiles('#layoutFile', 'tests/fixtures/lettering.json')
  await page.waitForFunction(() =>
    document.querySelector('#layoutName').textContent.includes('Writing test'),
  )
  await page.setInputFiles('#profileFile', 'tests/fixtures/workers.json')
  await page.waitForFunction(() => document.querySelector('#name').value === 'Visitor')
  await click('#asRole')
  await visible('practice')
  await click('#play')
  assert.equal(await page.locator('#destinations option').count(), 2)
  await select('aimMode', 'write')
  await page.fill('#letters', '文')
  await shot('ink')
  await page.mouse.click(720, 450)
  await click('#play')
  await page.waitForFunction(() => document.querySelector('#clock').textContent >= '00:03')
  await shot('ink-after')
  const ledger = await save()
  const mark = entries(ledger).find((e) => e.kind === 'contact')
  assert.match(mark.words, /Wrote/)
  const writing = new Replay(ledger)
  assert.equal(writing.at(mark.tick).items[0].marks[0].char, '文')
  assert.equal(writing.at(mark.tick - 1).items[0].marks.length, 0)
  const separate = async () => {
    const boxes = await page.evaluate(() =>
      ['practice', 'dock', 'people']
        .map((id) => document.getElementById(id))
        .concat(document.querySelector('nav'))
        .map((el) => el.getBoundingClientRect().toJSON())
        .filter((r) => r.width),
    )
    for (const [i, a] of boxes.entries()) {
      assert.ok(
        a.left >= 0 &&
          a.top >= 0 &&
          a.right <= page.viewportSize().width &&
          a.bottom <= page.viewportSize().height,
        JSON.stringify(a),
      )
      for (const b of boxes.slice(i + 1))
        assert.ok(
          a.right <= b.left || b.right <= a.left || a.top >= b.bottom || b.top >= a.bottom,
          JSON.stringify([a, b]),
        )
    }
  }
  await separate()
  await page.setViewportSize({ width: 390, height: 844 })
  await select('aimMode', 'slide')
  await click('#speak')
  await shot('phone')
  await separate()
  await page.setViewportSize({ width: 844, height: 390 })
  await shot('landscape')
  await separate()
  await click('#leave')
  await visible('practice', false)
  assert.deepEqual(errors, [])
  console.log(
    'Local practice, speech, saving, hearing and custom rooms work with network disabled.',
  )
} finally {
  await browser.close()
}
