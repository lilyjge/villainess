import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { offline, out } from './body-page.mjs'
import { aperture, start } from '../src/content/physical.ts'
import { labStudies as studies, modes } from '../src/content/balance.ts'

await offline(async (page) => {
  const select = (id, label) => page.selectOption('#' + id, { label })
  const click = (id) => page.click('#' + id)
  const seek = (t) => page.evaluate((t) => window.palace.seek(t), t)
  const snap = (name) => page.screenshot({ path: out + name + '.png' })
  const save = () => page.evaluate(() => window.palace.run.w.save())
  const packet = () => page.evaluate(() => window.palace.run.senses.read(0))
  // The archived tray comparison still starts at its original tick.
  await select('study', 'Pass a loaded tray')
  await seek(6)
  await snap('start')
  await seek(201)
  const handoff = await packet(),
    state = await save()
  await snap('handoff')
  await select('angle', 'Hands')
  await select('layer', 'Contacts')
  await snap('contacts')
  await select('layer', 'Colliders')
  await page.waitForFunction(() => palace.lens.shapes.group.parent === palace.lens.shapes.scene)
  await snap('colliders')
  const shapes = await page.evaluate(() => {
    const { lens, run } = palace
    const geometry = lens.shapes.group.children.filter((c) => !c.isInstancedMesh && c.visible)
    return {
      size: geometry.length,
      expected: run.w.model.ngeom,
      floor: geometry[0].name,
      arrows: lens.shapes.arrows.count,
    }
  })
  assert.equal(shapes.size, shapes.expected)
  assert.equal(shapes.floor, 'fixed0')
  assert(shapes.arrows > 0 && shapes.arrows % 2 === 0)
  await select('layer', 'Contacts')
  await page.mouse.move(191, 353)
  await page.mouse.down()
  await page.mouse.move(312, 383, { steps: 6 })
  await page.mouse.up()
  assert.deepEqual(await save(), state)
  assert.deepEqual(await packet(), handoff)
  await page.click('[data-panel=inspect]')
  await page.waitForSelector('#inspect details')
  assert.equal(await page.locator('#inspect details button[data-axis]').count(), 38)
  assert.equal(await page.locator('#inspect details[data-id^=hit]').count(), state.impacts.length)
  await page.locator('#inspect details[data-id^=hit] summary').first().click()
  assert((await page.locator('#inspect').innerText()).includes('Angular impulse'))
  const text = await page.locator('#inspect').innerText()
  assert(text.includes('p0_Thumb_R') && text.includes('p1_Thumb_R'))
  await click('private')
  assert(!(await page.locator('#stage').isVisible()))
  const rect = await page.locator('#eye').boundingBox()
  const screen = await page.locator('#screen').boundingBox()
  assert(Math.abs(rect.x - screen.x) < 1 && Math.abs(rect.width - screen.width) < 1)
  await snap('private')
  const w = Math.min(rect.width, rect.height * 1.6)
  const u = 0.5,
    v = 0.51
  await page.mouse.click(
    rect.x + rect.width / 2 + w * (u - 0.5),
    rect.y + rect.height / 2 + (w / 1.6) * (v - 0.5),
  )
  await page.fill('#delay', '12')
  await click('pixel')
  const after = await save()
  const c = after.commands.at(-1)
  assert.equal(c.source, 'pixel')
  assert.equal(c.at, 213)
  assert(Math.abs(c.wrist[0]) < 0.02 && c.wrist[2] > 0.41 && c.wrist[2] < 0.58, JSON.stringify(c))
  await click('private')
  await click('undo')
  assert.equal((await save()).commands.at(-1).cancelled, 201)
  await click('step')
  assert.equal((await save()).tick, 202)
  await page.click('summary:text("Direct joint")')
  await select('axis', 'elbow_R')
  await select('mode', 'effort')
  await page.fill('#delay', '0')
  await page.fill('#fade', '0')
  await page.fill('#value', '-12')
  await page.fill('#cap', '2.3')
  await click('drive')
  await click('step')
  const force = await page.evaluate(() => {
    const w = palace.run.w
    return w.data.actuator_force[w.rigs[0].axes.find((a) => a.name === 'elbow_R').u]
  })
  assert.equal(force, -2.3)
  const disk = await save(),
    before = await packet()
  const download = page.waitForEvent('download')
  await click('save')
  const file = await (await download).path()
  await click('next')
  await page.setInputFiles('#file', file)
  await page.waitForFunction(
    () => document.querySelector('#receipt').textContent.includes('verified'),
    null,
    { timeout: 6000 },
  )
  assert.deepEqual(await save(), disk)
  assert.deepEqual(await packet(), before)
  await select('layer', 'Silk')
  await click('play')
  await page.waitForFunction(() => palace.run.w.tick >= 211)
  await click('play')
  assert(!(await page.locator('body').evaluate((b) => b.classList.contains('playing'))))
  await click('restart')
  assert.equal((await save()).tick, 0)
  await select('study', 'Cylinder')
  await select('layer', 'Colliders')
  await seek(40)
  const beforePush = await packet()
  const origin = await page.evaluate(() => {
    const { lens, run } = palace
    const p = lens.controls.target.clone().fromArray(run.w.at('loose0')).project(lens.camera)
    const r = lens.renderer.domElement.getBoundingClientRect()
    return [r.left + ((1 + p.x) * r.width) / 2, r.top + ((1 - p.y) * r.height) / 2]
  })
  await click('pushMode')
  await page.fill('#pushN', '2')
  await page.fill('#pushTicks', '9')
  await page.mouse.move(...origin)
  await page.mouse.down()
  await page.mouse.move(origin[0] + 104, origin[1] - 20, { steps: 4 })
  await snap('force')
  await page.mouse.up()
  const pushed = await save()
  assert.equal(pushed.tick, 40)
  assert.equal(pushed.loads.length, 1, await page.locator('#forceHint').innerText())
  const [push] = pushed.loads
  assert.equal(push.body, 'loose0')
  assert.equal(push.duration, 9)
  assert(Math.abs(Math.hypot(...push.force) - 2) < 1e-8)
  assert(Math.hypot(...push.point) > 0.028)
  assert.deepEqual(await packet(), beforePush)
  await snap('queued')
  await click('step')
  assert(!(await page.locator('#forceTool').isVisible()))
  await page.locator('button[data-cancel-push]').click()
  assert.equal((await save()).loads[0].cancelled, 41)
  await seek(60)
  const withPush = await save()
  await select('angle', 'Overhead')
  await seek(15)
  assert.equal((await save()).loads.length, 0)
  await seek(60)
  assert.deepEqual(await save(), withPush)
  await click('pushMode')
  await click('private')
  assert(!(await page.locator('#forceTool').isVisible()))
  await click('private')
  assert(await page.evaluate(() => palace.lens.controls.enabled))
  await select('layer', 'Silk')
  console.log('screen-space force, cancellation and replay from another camera matched')
  await click('settings')
  assert(await page.isChecked('#noSlip'))
  await page.uncheck('#noSlip')
  await page.fill('#mass', '8')
  await page.fill('#material', '0.025')
  await select('rate', '480 Hz')
  await page.click('#options button.primary')
  await seek(260)
  const heavy = await page.evaluate(() => ({
    kg: palace.run.w.fixture.objects[0].kg,
    mu: palace.run.w.fixture.objects[0].mu,
    y: palace.run.w.at('loose0')[1],
    n: palace.run.w.spec.substeps,
  }))
  assert(heavy.kg === 8 && heavy.mu === 0.025 && heavy.y < 1.1 && heavy.n === 8)
  assert.equal(await page.evaluate(() => palace.run.w.spec.noSlip), false)
  await select('study', 'Pass a loaded tray')
  const previous = await page.evaluate(() => palace.run.study)
  await click('settings')
  await select('balance', 'Joint feedback only')
  await page.click('#options button.primary')
  await page.waitForFunction(() => palace.run.settings.balance === 'joints')
  const changed = await page.evaluate(() => palace.run.study)
  for (const p of previous.fixture.people) p.balance = 'joints'
  // Unchanged controls shouldn't assign an explicit material to every part
  // or overwrite subsequent grip requests with the first requested force.
  assert.deepEqual(changed, previous)
  await select('study', 'Balance · chest push')
  await page.click('[data-panel=inspect]')
  await seek(280)
  assert.deepEqual(
    (await save()).fixture.people.map((p) => p.balance),
    modes,
  )
  await page.waitForSelector('#inspect table')
  assert.match(await page.locator('#inspect').innerText(), /Pelvis aid[\s\S]*Off[\s\S]*Joints/)
  await snap('balance')
  const centred = () =>
    page.evaluate(() => {
      const { lens, run } = palace
      return (
        lens.camera.position.z < 5 &&
        run.w.rigs.every((_, i) => {
          const p = lens.camera.position
            .clone()
            .fromArray(run.w.at('p' + i + '_Hips'))
            .project(lens.camera)
          return Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9 && Math.abs(p.z) <= 1
        })
      )
    })
  assert(await centred())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => palace.lens.camera.aspect < 1)
  assert(await centred())
  await snap('balance-narrow')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForFunction(() => palace.lens.camera.aspect > 1)
  await select('study', 'Unassisted walk')
  assert.match(await page.locator('#actor option').first().innerText(), /Off/)
  await select('study', 'Walk and turn')
  assert.match(await page.locator('#actor option').last().innerText(), /93% · Pelvis aid/)
  await select('study', 'The apple room')
  await seek(110)
  await page.evaluate(() => palace.frame('Hands', 'overlay'))
  assert.equal(await page.inputValue('#angle'), 'Hands')
  assert.equal(await page.inputValue('#layer'), 'overlay')
  assert(Math.abs((await page.evaluate(() => palace.run.w.at('loose0')[1])) - 1.061) < 0.001)
  console.log('offline controls, body effort, exposure, save, cancellation and load checks passed')
  // Follow the guide using only the controls available to a person. No
  // pre-set joint pose, preloaded commands or external forces in this room.
  await select('study', 'Free play')
  assert.equal(await page.evaluate(() => palace.run.w.spec.noSlip), true)
  assert.deepEqual((await save()).commands, [])
  await page.fill('#fade', '35')
  await page.click('summary:text("Look & speak")')
  await click('look')
  await select('side', 'Both')
  const delay = (tick) => page.fill('#delay', String(tick))
  const reach = async (tick, y, z) => {
    await delay(tick)
    await page.fill('#y', String(y))
    await page.fill('#z', String(z))
    await click('reach')
  }
  await reach(0, 1.28, 0.28)
  await reach(60, 1.12, 0.39)
  await delay(120)
  await click('grip')
  await reach(180, 1.31, 0.39)
  await delay(260)
  await click('release')
  await delay(0)
  await select('layer', 'Silk')
  await select('angle', 'Hands')
  const heights = () => page.evaluate(() => [0, 1].map((i) => palace.run.w.at('loose' + i)[1]))
  const rest = await heights()
  await page.locator('#time').fill('245')
  const lifted = await heights()
  assert(lifted.every((h, i) => h > rest[i] + 0.18))
  await snap('free-play')
  await page.locator('#time').fill('340')
  assert((await heights()).every((h, i) => Math.abs(h - rest[i]) < 0.002))
  assert.deepEqual((await save()).loads, [])
  console.log('manual free play lifted and released two separate objects', rest, lifted)
  for (const jam of [false, true]) {
    const packets = []
    for (const red of [false, true]) {
      const s = aperture(jam, red)
      await select('study', s.fixture.name)
      await seek(202)
      const input = await packet()
      packets.push(input)
      await writeFile(
        out + s.fixture.name + '.png',
        Buffer.from(input.image.png.split(',')[1], 'base64'),
      )
      const sound = input.sounds.find((e) => e.sound === 'voice')
      assert.equal(sound.tick, 176)
      assert.equal(sound.words, jam ? undefined : 'Wait.')
      assert.equal(sound.strength, jam ? 'faint' : 'loud')
      await seek(5)
      await select('angle', 'Overhead')
      await seek(202)
      assert(
        (await packet()).image.png === input.image.png,
        'spectator or seek changed private evidence',
      )
    }
    assert.equal(packets[0].image.png === packets[1].image.png, jam)
    for (const p of packets) p.image.png = 'checked separately'
    assert.deepEqual(...packets)
    console.log(jam ? 'occluded packets match' : 'visible packets differ only in the image')
  }
  // Run the same timed drive in Node, in the browser with a full cadence
  // of offscreen eyes and finally with both the eyes and orbit lens enabled.
  const results = []
  for (const [name, tick] of [
    ['Pass a loaded tray', 201],
    ['One desk, two statures', 259],
    ['Loose pusher', 164],
    ['Hinged lid', 110],
    ['Recovery step', 123],
    ['Walk and turn', 181],
    ['Balance · step and stop', 110],
    ['Balance · recovery', 133],
    ['Balance · reach and turn', 315],
    ['Balance · carry and return', 780],
    ['Moon gate', 495],
    ['West threshold', 520],
    ['Blocked passage', 520],
    ['Rolling and sticking', 68],
    ['Heavy impact', 98],
    ['Behind the blind', 34],
  ]) {
    const s = studies.find((s) => s.fixture.name === name)
    const w = start(s)
    w.advance(tick)
    const ref = w.save()
    w.free()
    for (const spectator of [false, true]) {
      const actual = await page.evaluate(
        ({ s, tick, spectator }) => {
          palace.load(s)
          const { lens, run } = palace
          for (let i = 0; i < tick; i++) {
            run.advance()
            if (spectator && i % 6 === 0) lens.draw(run.w)
          }
          palace.render()
          return {
            state: run.w.save(),
            errors: lens.set.errors(run.w),
            eye: run.senses.read(0).image?.tick,
          }
        },
        { s, tick, spectator },
      )
      assert.deepEqual(actual.state.commands, ref.commands)
      assert.equal(actual.state.tick, ref.tick)
      const error = Math.max(...ref.state.map((n, i) => Math.abs(n - actual.state.state[i])))
      assert.equal(error, 0, name + ' state error ' + error)
      assert.deepEqual(actual.state.impacts, ref.impacts)
      assert(actual.eye <= tick - 2 && tick - actual.eye < 12)
      assert(actual.errors.every((m) => Object.values(m).every((x) => x < 0.000003)))
      results.push({ name, tick, spectator, error, eyes: actual.eye, fit: actual.errors })
    }
    console.log(name, tick, 'matched')
  }
  await writeFile(out + 'parity.json', JSON.stringify(results, null, 2))
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await snap('narrow')
})
