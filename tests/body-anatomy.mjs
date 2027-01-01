import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { offline } from './body-page.mjs'

const out = 'test-results/anatomy'
await mkdir(out, { recursive: true })
await offline(async (page) => {
  const click = (key) => page.click('#' + key, { timeout: 5000 })
  const select = (key, label) => page.selectOption('#' + key, { label }, { timeout: 5000 })
  const wait = () =>
    page.waitForFunction(() => !document.body.classList.contains('playing'), undefined, {
      timeout: 12000,
    })
  const snap = async (key) => {
    await page.evaluate(() => palace.render())
    await page.screenshot({ path: out + '/' + key + '.jpg', quality: 93 })
  }
  const state = () => page.evaluate(() => palace.run.w.save().state)
  const local = () => page.evaluate(() => palace.run.senses.read(0))
  const move = async (label) => {
    await select('motionTest', label)
    await click('tryMotion')
    await wait()
  }
  const angle = (name) =>
    page.evaluate((n) => (palace.run.w.joint('p0_' + n) * 180) / Math.PI, name)
  assert.equal(await page.inputValue('#angle'), 'Studio')
  assert.equal(await page.locator('#axis option').count(), 126)
  assert.equal(await page.locator('#region option').count(), 16)
  assert(!(await page.isVisible('#grip')) && !(await page.isVisible('#walk')))
  assert.deepEqual((await local()).actions, ['joint', 'speak', 'off', 'cancel'])
  assert.equal((await local()).body.joints.length, 126)
  await snap('Human')
  await move('Thumb to index')
  const initial = await state(),
    packet = await local()
  assert(packet.body.touch.some((c) => c.segment === 'ThumbTip_L' && c.newtons > 0.4))
  assert(packet.body.touch.some((c) => c.segment === 'IndexTip_L' && c.newtons > 0.4))
  assert(packet.image?.png?.length > 100)
  await snap('Opposition')
  await page.click('[data-detail="Reverse"]')
  await select('layer', 'Contacts')
  await snap('Contact')
  await select('layer', 'Colliders')
  await snap('Solids')
  await select('angle', 'Scene')
  await select('layer', 'Figure')
  await snap('Room')
  await click('private')
  assert(!(await page.isVisible('#stage')))
  assert(await page.isVisible('#eye'))
  assert(!(await page.isVisible('#studioInfo')))
  await snap('Private')
  assert.deepEqual(await state(), initial)
  assert.deepEqual(await local(), packet)
  await click('private')
  await select('angle', 'Studio')
  const ready = page.waitForEvent('download')
  await click('save')
  const download = await ready
  const archive = await readFile(await download.path())
  await page.click('[data-limb="R"]')
  await select('region', 'Wrist')
  await page.locator('#pose-wrist_R').focus()
  await page.keyboard.press('ArrowRight')
  await wait()
  assert(Math.abs((await angle('wrist_R')) - 1) < 0.2)
  await move('Wrist extension')
  assert((await angle('wrist_R')) < -55)
  assert(Math.abs(await angle('wrist_L')) < 0.35)
  await snap('Wrist')
  await click('undo')
  await wait()
  assert(Math.abs((await angle('wrist_R')) - 1) < 0.2)
  await page.setInputFiles('#file', {
    name: 'check.json',
    mimeType: 'application/json',
    buffer: archive,
  })
  await page.waitForFunction(
    () => document.querySelector('#receipt').textContent.startsWith('Replayed and verified'),
    undefined,
    { timeout: 8000 },
  )
  assert.deepEqual(await state(), initial)
  assert.deepEqual(await local(), packet)
  await page.evaluate(() => {
    const n = palace.run.w.tick
    palace.seek(0)
    palace.seek(n)
  })
  assert.deepEqual(await state(), initial)
  assert.deepEqual(await local(), packet)
  await click('fresh')
  await move('Extend · fingers free')
  assert((await angle('middlePIP_R')) > 50)
  await snap('RelaxedExtension')
  await move('Flex · fingers free')
  assert((await angle('middlePIP_R')) < 30)
  await snap('RelaxedFlexion')
  await select('region', 'Middle finger')
  await page.waitForFunction(
    () => document.querySelector('#sliders').innerText.includes('Free'),
    undefined,
    { timeout: 3000 },
  )
  assert.equal((await local()).body.joints.find((j) => j.name === 'middlePIP_R').effort, 0)
  await click('neutral')
  await wait()
  assert(!(await page.innerText('#sliders')).includes('Free'))
  await click('relax')
  await wait()
  assert((await page.innerText('#sliders')).includes('Free'))
  await click('fresh')
  await move('Raise both arms')
  await snap('Shoulders')
  await click('fresh')
  await move('Bend knees')
  await snap('Knees')
  await click('fresh')
  await move('Lift individual toes')
  await snap('Feet')
  await click('fresh')
  await click('limp')
  await wait()
  assert(await page.evaluate(() => palace.run.w.at('p0_Head')[1] < 0.3))
  assert(await page.isDisabled('#tryMotion'))
  await snap('Passive')
  await click('fresh')
  assert.equal(await page.evaluate(() => palace.run.w.commands.length), 0)
  await select('study', 'Free play')
  await click('settings')
  await page.check('#useAdult')
  assert(await page.isDisabled('#balance'))
  assert(await page.locator('#rate option[value="240"]').evaluate((item) => item.disabled))
  await page.click('#options button[value="apply"]')
  await page.waitForFunction(() => document.body.hasAttribute('data-adult'))
  assert(
    await page.evaluate(
      () => palace.run.w.fixture.objects.length > 0 && palace.run.w.commands.length === 0,
    ),
  )
  await snap('FreeRoom')
  await select('study', 'Pass a loaded tray')
  assert(await page.isVisible('#grip'))
  assert.equal(await page.inputValue('#angle'), 'Scene')
  await select('study', 'Human anatomy')
  assert.equal(await page.inputValue('#angle'), 'Studio')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await select('region', 'Wrist')
  await snap('Narrow')
  // Both actors have real bodies. The same words arrive during a raised-hand movement.
  // Compare everything the operator can see or hear, including delivery ticks.
  const observe = async (hidden, red) =>
    page.evaluate(
      ({ hidden, red }) => {
        const s = palace.study('Human anatomy'),
          f = s.fixture
        f.people.push({ ...f.people[0], x: -0.4, z: 1.82, yaw: Math.PI })
        const tile = {
          at: [0.02, 1.52, 1.15],
          size: [0.19, 0.21, 0.018],
          fixed: true,
          color: red ? 0xd82213 : 0x108e84,
        }
        f.objects = [tile]
        if (hidden)
          f.objects.push({
            at: [0, 1.47, 0.85],
            size: [1.34, 1.45, 0.032],
            fixed: true,
            color: 0x6c847c,
          })
        palace.load(s)
        const { run } = palace
        const joints = {
          shoulder_L: 53,
          elbow_L: 72,
          spread_L: 2,
          neckBend: 10,
          eyeYaw: 4,
          eyePitch: 7,
        }
        for (const [joint, degrees] of Object.entries(joints)) {
          if (
            !run.send(0, {
              kind: 'joint',
              mode: 'position',
              joint,
              value: (degrees * Math.PI) / 180,
              fade: 36,
              duration: 140,
            })
          )
            throw Error(joint)
        }
        run.send(1, { kind: 'speak', words: 'Yes.', level: 62, duration: 60 }, 10)
        run.advance(62)
        palace.render()
        return run.senses.read(0)
      },
      { hidden, red },
    )
  for (const hidden of [false, true]) {
    const a = await observe(hidden, false),
      b = await observe(hidden, true)
    const name = hidden ? 'Screen' : 'Visible'
    assert.equal(a.tick, 62)
    assert.equal(a.image.tick, 60)
    assert.deepEqual(
      a.sounds.map((s) => s.words),
      ['Yes.'],
    )
    assert(a.image.png.startsWith('data:image/png;base64,'))
    assert(a.body.joints.length === 126)
    await writeFile(out + '/' + name + '.png', Buffer.from(a.image.png.split(',')[1], 'base64'))
    assert.equal(a.image.png === b.image.png, hidden)
    a.image.png = b.image.png = 'compared'
    assert.deepEqual(a, b)
  }
  console.log('Visible color changes only pixels. Behind a screen all personal evidence matches.')
  console.log(
    'Direct joints, pressure, views, archive, independent sides, release, setup and narrow layout passed',
  )
})
