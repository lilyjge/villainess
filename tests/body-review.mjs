import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { checkLandings } from './body-surface.mjs'
import { offline, out } from './body-page.mjs'
const partial = process.argv.includes('--partial')
const shots = 'test-results/physical/review/'
await mkdir(shots, { recursive: true })
await offline(
  async (page) => {
    const image = () =>
      page.locator('.media img').evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())))
    async function snap(label) {
      await image()
      await page.screenshot({ path: shots + label + '.png' })
    }
    const goto = async (name) => {
      await page.click('nav a[href="#' + name + '"]')
      await page.waitForSelector('nav a[href="#' + name + '"][aria-current]')
    }
    const overflow = async (name) =>
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' viewport overflow',
      )
    const replay = () =>
      page
        .locator('#review a.action')
        .first()
        .evaluate((a) => a.href)
    const review = page.url()
    const runs = await page.evaluate(
      () => JSON.parse(document.querySelector('#data').textContent).runs,
    )
    if (!partial) {
      assert.equal(runs.length, 196)
      await checkLandings(page, runs)
      for (const r of runs.filter((r) => !r.near)) {
        const first = r.decisions.find((d) => d.action === 'grasp')
        assert.equal(r.scored, first ? r.finish - first.submitted : 0)
        if (r.transfer)
          assert(r.resting && r.longest >= 30 && r.movedMm >= 100 && r.lostTick === null)
      }
    }
    const chosen = runs.find(
      (r) =>
        r.mode === 'wrist' && r.rate === 720 && r.policy === 'update' && r.layout === 'recorded',
    )
    const close = chosen.decisions.find((d) => d.action === 'grasp')
    const link = await replay()
    assert.equal(new URL(link).hash.slice(1).split('&')[0], 'recording=' + chosen.key)
    assert(link.includes('tick=' + close.instant))
    await snap('approach')
    await page.locator('.steps button').first().click()
    assert((await replay()).includes('tick=12'))
    await page.selectOption('#scenario', 'blind6')
    await page.selectOption('#mode', 'pixel')
    await page.selectOption('#rate', '1440')
    await snap('blind')
    assert.equal(await page.locator('#review .chosen .loss').innerText(), 'Missed')
    await page.selectOption('#scenario', 'open6')
    assert.equal(await page.locator('#review .chosen .win').innerText(), 'Lifted')
    await page.getByRole('button', { name: 'Fixed approach', exact: true }).click()
    assert.equal(await page.locator('#review .chosen .loss').innerText(), 'Missed')
    if (!partial) {
      await page.selectOption('#scenario', 'material')
      await page.getByRole('button', { name: 'Revised approach', exact: true }).click()
      assert.equal(await page.locator('#review .chosen .loss').innerText(), 'Fell')
      await page.getByRole('button', { name: 'Short strides + retry', exact: true }).click()
      assert.equal(await page.locator('#review .chosen .win').innerText(), 'Placed')
      assert((await replay()).includes('recording=1440-room-material-pixel-steady'))
      await page.selectOption('#scenario', 'shift6')
      await page.selectOption('#rate', '720')
      assert.equal(await page.locator('.steps button').count(), 4)
      assert((await replay()).includes('recording=720-room-shift6-pixel-retry'))
      assert((await replay()).includes('tick=437'))
      await snap('retry')
      await page.getByRole('button', { name: 'One retry', exact: true }).click()
      assert((await replay()).includes('tick=719'))
      assert.equal(await page.locator('#review .chosen .loss').innerText(), 'Dropped')
      await snap('landing-before')
      const point = () => page.locator('.mark').evaluate((e) => parseFloat(e.style.left))
      assert.equal(await point(), 56.25)
      await page.getByRole('button', { name: 'Check landing point', exact: true }).click()
      assert((await replay()).includes('recording=720-room-shift6-pixel-clear'))
      assert((await replay()).includes('tick=719'))
      assert.equal(await page.locator('#review .chosen .win').innerText(), 'Placed')
      assert((await point()) < 49)
      await snap('landing-after')
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const name of ['eyes', 'hands', 'movement', 'materials', 'motors', 'timing']) {
      await goto(name)
      await overflow(name)
      if (['eyes', 'materials'].includes(name)) await snap(name + '-phone')
    }
    await page.setViewportSize({ width: 1440, height: 930 })
    for (const name of ['hands', 'movement', 'materials', 'motors', 'timing']) {
      await goto(name)
      await overflow(name)
      await snap(name)
      if (name === 'motors') {
        assert.equal(await page.locator('#joint option').count(), 66, 'Detailed joint list')
        await page.selectOption('#handModel', 'grouped')
        assert.equal(await page.locator('#joint option').count(), 38)
        await page.selectOption('#stature', '1.08')
        assert((await replay()).includes('scale=1.08'))
      }
    }
    if (!partial) {
      const paths = await page.evaluate(() =>
        [...JSON.parse(document.querySelector('#data').textContent).groups].flatMap((g) =>
          g.items.map((x) => x.shot),
        ),
      )
      assert.equal(paths.length, 75)
      assert.equal(new Set(paths).size, paths.length)
      await page.evaluate(async (paths) => {
        for (const file of paths) {
          const img = new Image()
          img.src = 'scenes/' + file
          await img.decode()
          if (img.naturalWidth < 800) throw Error('Unusable still ' + file)
        }
      }, paths)
    }
    console.log('Checked sections, mobile fit, hidden and visible cues, both joint maps')
    await page.goto(link, { timeout: 60000 })
    await page.waitForSelector('body[data-ready=true]', { timeout: 60000 })
    const png = await readFile(out + 'control/' + close.eye, 'base64')
    const before = await page.evaluate(() => ({
      tick: palace.run.w.tick,
      eye: palace.run.senses.read(0).image?.png,
      max: document.querySelector('#time').max,
      name: document.querySelector('#studyNo').textContent,
    }))
    assert.equal(before.tick, close.instant)
    assert.equal(+before.max, chosen.finish)
    assert.equal(before.name, 'Recorded run')
    assert(
      before.eye === 'data:image/png;base64,' + png,
      'Replay eye differs from the actual decision frame',
    )
    await page.screenshot({ path: shots + 'restore.png' })
    const archive = JSON.parse(await readFile(out + 'control/' + chosen.archive, 'utf8'))
    const final = await page.evaluate((end) => {
      palace.seek(end)
      return JSON.stringify(palace.run.w.save())
    }, chosen.finish)
    assert(final === JSON.stringify(archive.current), 'Lab replay did not reach the archived state')
    await page.evaluate((t) => palace.seek(t), close.instant)
    await page.click('[data-panel="log"]')
    await page.click('#takeOver')
    await page.evaluate(() => palace.run.advance(170))
    assert(await page.evaluate(() => !palace.run.w.commands.some((c) => c.kind === 'grip')))
    console.log(
      'Matched the eye at',
      close.instant,
      'and the entire final world at',
      chosen.finish,
      'then took over before the grip',
    )
    await page.reload({ waitUntil: 'commit' })
    await page.locator('#preparing[open] button').click()
    await page.waitForSelector('body[data-ready=true]')
    assert.equal(await page.evaluate(() => palace.run.w.tick), 0)
    assert.equal(await page.locator('#preparing').isVisible(), false)
    await page.goto(review + '#motors')
    await page.waitForSelector('body[data-ready=true]')
    await page.selectOption('#stature', '1.08')
    await page.goto(await replay())
    await page.waitForSelector('body[data-ready=true]')
    assert(
      await page.evaluate(
        () =>
          palace.run.w.fixture.people[0].scale === 1.08 &&
          document.querySelector('#axis').value === 'thumbTip_R',
      ),
    )
  },
  1440,
  930,
  'Physical.html',
)
