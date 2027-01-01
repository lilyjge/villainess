import assert from 'node:assert/strict'
import { offline, out } from './body-page.mjs'
import { labStudies } from '../src/content/balance.ts'
import { Playback } from '../src/lab/playback.ts'

await offline(async (page) => {
  const choose = (name) => page.selectOption('#study', { label: name })
  const snap = (name) => page.screenshot({ path: out + 'physical-' + name + '.png' })
  const seek = (tick) => page.evaluate((t) => palace.seek(t), tick)
  const read = () => page.evaluate(() => palace.run.senses.read(0))
  const compare = async (name, tick) => {
    const s = labStudies.find((v) => v.fixture.name === name)
    assert(s, name)
    const p = new Playback(s)
    const w = p.w
    let ref
    try {
      w.advance(tick)
      ref = JSON.stringify(w.save())
    } finally {
      p.free()
    }
    await choose(name)
    for (const spectator of [false, true]) {
      const state = await page.evaluate(
        ({ spectator, tick }) => {
          const p = palace.run
          p.seek(0)
          for (let i = 0; i < tick; i++) {
            p.advance()
            if (spectator && i % 5 === 0) palace.lens.draw(p.w)
          }
          palace.render()
          return JSON.stringify(p.w.save())
        },
        { spectator, tick },
      )
      if (state !== ref) {
        const a = JSON.parse(state),
          b = JSON.parse(ref)
        console.log(
          Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])),
          'first difference',
          a.state.findIndex((x, i) => x !== b.state[i]),
        )
      }
      assert(state === ref, name + ' diverged at ' + tick + ' with spectator ' + spectator)
      assert((await read()).image)
    }
    console.log('Matched', name, tick)
  }
  for (const [study, tick, label] of [
    ['Cord · catch on a peg', 118, 'peg'],
    ['Seam · break under load', 258, 'seam'],
    ['Heat · Conductive cylinder', 251, 'contact'],
    ['Pour · tip the cup', 97, 'pour'],
    ['Pour · tip the cup · 64 samples', 99, 'fine-pour'],
    ['Grip · Block · grouped', 276, 'grouped'],
    ['Grip · Block · five digits', 276, 'detailed'],
    ['Passage · Moon gate', 650, 'passage'],
    ['High shelf · Raised arm', 320, 'high'],
    ['Shared tray · Take the weight', 271, 'sharing'],
  ]) {
    await compare(study, tick)
    await snap(label)
  }
  await page.click('[data-panel="log"]')
  await page.click('#takeOver')
  assert(
    await page.evaluate(() => {
      const { run } = palace
      return (
        !run.duration &&
        run.w.tick === 271 &&
        run.w.active(0).some((c) => c.kind === 'grip') &&
        run.w.commands.filter((c) => c.actor === 0 && c.at >= 271).every((c) => c.cancelled === 271)
      )
    }),
  )
  await page.click('#settings')
  await page.check('#freeStart')
  await page.click('#options button.primary')
  await page.waitForFunction(() => palace.run.settings.freeStart && !palace.run.w.commands.length)
  await page.check('#highReach')
  await page.click('#reach')
  assert(await page.evaluate(() => palace.run.w.commands.at(-1)?.high))
  await page.uncheck('#highReach')
  await compare('Hand · fingertip pinch', 276)
  await snap('pinch')
  assert.equal(await page.locator('#axis option').count(), 66)
  await compare('Touch · catch a slip', 248)
  const feel = await read()
  assert(feel.body.touch.some((t) => t.slip && Math.hypot(...t.slip) > 0.015))
  await page.click('#bodySignals summary')
  await page.waitForFunction(() =>
    document.querySelector('#touchReadings').textContent.includes('Slip'),
  )
  await page.locator('#bodySignals').scrollIntoViewIfNeeded()
  await snap('touch')
  await page.click('#bodySignals summary')
  // Change only the finish of the object below the gaze line. Hold the
  // body, timing, contact surfaces, words and camera pose fixed.
  const color = async (pitch, paint) =>
    page.evaluate(
      ({ pitch, paint }) => {
        const s = palace.study('Touch · catch a slip')
        s.commands.find((c) => c.joint === 'eyePitch').value = pitch
        s.fixture.objects[0].color = paint
        palace.load(s)
        palace.seek(248)
        return palace.run.senses.read(0)
      },
      { pitch, paint },
    )
  for (const pitch of [-0.44, 0.18]) {
    const a = await color(pitch, 0xec2020)
    const b = await color(pitch, 0x20b4a0)
    assert.equal(a.image.png === b.image.png, pitch < 0)
    a.image.png = b.image.png = ''
    assert.deepEqual(a, b)
  }
  await compare('Sight · glance', 58)
  const before = await read()
  await snap('gaze-left')
  await seek(136)
  const right = await read()
  assert.notEqual(right.image.png, before.image.png)
  await snap('gaze-right')
  await page.selectOption('#angle', { label: 'Courtyard' })
  await seek(58)
  assert.deepEqual(await read(), before)
  await choose('Reach · open · 0 cm')
  await seek(12)
  await page.fill('#strength', '0.79')
  await page.fill('#delay', '84')
  await page.locator('#eye').evaluate((img) => img.decode())
  const bounds = await page.locator('#eye').boundingBox()
  const width = Math.min(bounds.width, bounds.height * 1.6)
  const choosePoint = () =>
    page.mouse.click(
      bounds.x + bounds.width / 2 + (313 / 448 - 0.5) * width,
      bounds.y + bounds.height / 2 + ((201 / 280 - 0.5) * width) / 1.6,
    )
  await choosePoint()
  await page.click('#tryLift')
  const queued = await page.evaluate(() => palace.run.edits)
  assert.deepEqual(
    queued.map((e) => e.at),
    [96, 161, 215, 258],
  )
  assert.deepEqual(
    queued.map((e) => e.pixel?.frame ?? null),
    [10, 10, null, 10],
  )
  await page.click('#undo')
  assert(
    await page.evaluate(() => palace.run.w.commands.slice(-4).every((c) => c.cancelled === 12)),
  )
  await page.click('#tryLift')
  await seek(352)
  assert(await page.evaluate(() => palace.run.w.at('loose0')[1] > 1.17))
  // The short guide uses the default zero delay. The exposure and
  // selected surface are the same, but the approach starts immediately.
  await page.fill('#delay', '0')
  await choose('Reach · open · 0 cm')
  await seek(12)
  await page.locator('#eye').evaluate((img) => img.decode())
  await choosePoint()
  await page.click('#tryLift')
  await seek(268)
  assert(await page.evaluate(() => palace.run.w.at('loose0')[1] > 1.17))
  await choose('Free play')
  await page.click('#settings')
  for (const key of ['eyes', 'fingers', 'tighten']) await page.selectOption('#' + key, 'on')
  await page.selectOption('#balance', 'delayed')
  await page.fill('#senseDelay', '3')
  await page.click('#options button.primary')
  await page.waitForFunction(() =>
    palace.run.w.fixture.people.every(
      (p) => p.balance === 'delayed' && p.eyes && p.fingers && p.tighten,
    ),
  )
  await page.click('#pinch')
  await page.getByText('Look & speak', { exact: true }).click()
  await page.click('#glance')
  await seek(56)
  assert.equal((await read()).body.tick, 53)
  const joint = await page.evaluate(() => palace.run.w.joint('p0_eyeYaw'))
  assert(joint > 0.21)
  const orders = await page.evaluate(() => palace.run.w.commands)
  assert(orders.some((c) => c.kind === 'grip' && c.pinch))
  await snap('free')
  console.log(
    'The eye controls moved the lens and the hidden paint change preserved the full private packet.',
  )
})
