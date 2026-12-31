import { offline, out } from './body-page.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { studies } from '../src/content/physical.ts'
await offline(
  async (page) => {
    const show = async (name) => page.screenshot({ path: out + name + '.png', fullPage: true })
    const { cases } = JSON.parse(await readFile(out + 'measurements/results.json', 'utf8'))
    assert.equal(await page.locator('#study option').count(), cases.length)
    if (cases.length < studies.length)
      assert.match(await page.locator('#summary').innerText(), /pending/)
    await show('measurements')
    await page.click('#warnings')
    assert.equal(await page.locator('#title').innerText(), 'Unstable tray')
    assert.match(await page.locator('#flag').innerText(), /load 2/)
    assert.equal(await page.locator('#pair').inputValue(), '720,1440')
    await show('sensitivity')
    const earlier = cases.some((x) => x.name === 'Unstable tray · earlier friction')
    const title = earlier ? 'Unstable tray · earlier friction' : 'Unstable tray'
    const index = cases.findIndex((r) => r.name === title)
    await page.selectOption('#study', String(index))
    await page.selectOption('#axis', { label: 'Load 2 · X (mm)' })
    assert.match(await page.locator('#note').innerText(), earlier ? /NoSlip off/ : /NoSlip on/)
    if (earlier) {
      assert.match(await page.locator('#flag').innerText(), /tick 276/)
      await show('sensitivity-earlier')
    }
    const download = page.waitForEvent('download')
    await page.click('#csv')
    const csv = await readFile(await (await download).path(), 'utf8')
    const data = csv
      .trim()
      .split('\n')
      .slice(1)
      .map((s) => s.split(',').map(Number))
    for (const [i, hz] of [720, 1440].entries()) {
      const { rows } = JSON.parse(
        await readFile(out + 'measurements/' + cases[index].base + '-' + hz + '.json', 'utf8'),
      )
      assert.equal(data.length, rows.length)
      for (const [t, , ...x] of data)
        assert(Math.abs(x[i] - rows[t].load[1].at[0] * 1000) < 0.00051)
    }
    if (cases[index].fine) {
      await page.selectOption('#pair', '1440,1920')
      assert.match(await page.locator('#flag').innerText(), /Additional/)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await show('measurements-narrow')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.selectOption('#pair', '720,1440')
    await page.locator('#seek').fill('313')
    await page.click('#links nav:first-child a:first-child')
    await page.waitForSelector('body[data-ready=true]')
    const { x, ...pose } = await page.evaluate(() => {
      const { run, lens } = palace,
        w = run.w
      return {
        name: w.fixture.name,
        rate: w.spec.substeps * 60,
        layer: lens.layer,
        tick: w.tick,
        x: w.at('loose1')[0],
        toe: w.impacts.some(
          (c) =>
            [c.a, c.b]
              .map((g) => w.names[w.model.geom_bodyid[g]])
              .sort()
              .join('/') === 'loose1/p0_Toe_L',
        ),
      }
    })
    assert.deepEqual(pose, {
      name: title,
      rate: 720,
      tick: 313,
      layer: 'solids',
      toe: earlier,
    })
    assert(Math.abs(x * 1000 - data[313][2]) < 0.00051)
    console.log(
      'All exported samples agree with both traces. The selected contact opens in the offline lab.',
    )
    // An opened replay shouldn't consume frames or jump ahead when its
    // tab returns to the foreground. Exercise both visibility transitions.
    const idle = await page.evaluate(async () => {
      const play = document.getElementById('play')
      const raf = window.requestAnimationFrame.bind(window)
      const frame = () => new Promise((resolve) => raf(resolve))
      const tick = () => palace.run.w.tick
      play.click()
      for (let i = 0; i < 12 && tick() === 313; i++) await frame()
      const paused = tick()
      if (paused <= 313) throw Error('Playback did not start')
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
      await frame()
      await frame()
      let requests = 0
      const original = window.requestAnimationFrame
      window.requestAnimationFrame = (callback) => {
        requests++
        return raf(callback)
      }
      await frame()
      await frame()
      window.requestAnimationFrame = original
      const frozen = tick() === paused && !document.body.classList.contains('playing')
      document.getElementById('step').click()
      return { requests, frozen, stepped: tick() === paused + 1 }
    })
    assert.deepEqual(idle, { requests: 0, frozen: true, stepped: true })
    console.log('Hidden playback pauses. The idle lab requests no further frames.')
  },
  1440,
  900,
  'Review.html',
)
