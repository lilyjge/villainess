import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { offline, out } from './body-page.mjs'
const { cases, rates } = JSON.parse(await readFile(out + 'balance.json', 'utf8'))
// A quiet stance can hide a dropped load. Check how it is supported
// after the return and the long pause, independently of the plots.
for (const rate of rates) {
  const trial = (name, balance) =>
    cases.find(
      (c) =>
        c.rate === rate && c.study.fixture.name === 'Balance · ' + name && c.balance === balance,
    )
  const carry = trial('carry and return', 'joints')
  assert(carry.heights.length > 780 && carry.heights.slice(275).every((r) => r[1] > 1.14))
  assert.deepEqual(carry.supports[1], ['loose0'])
  for (const side of ['L', 'R'])
    assert(carry.supports[0].some((s) => s.endsWith('_' + side) && /Thumb|Fingers/.test(s)))
  assert(!carry.bodies[0].fell && carry.bodies[0].settled !== null)
  assert.deepEqual(
    trial('recovery').bodies.map((b) => b.fell),
    [false, true],
  )
  assert.deepEqual(
    trial('hard push').bodies.map((b) => b.fell),
    [false, true, true],
  )
}
await offline(
  async (page) => {
    const snap = (name) => page.screenshot({ path: out + name + '.png', fullPage: true })
    const choose = (id, value) => page.selectOption('#' + id, String(value))
    const rows = page.locator('#readings tr')
    const seek = (tick) => page.locator('#seek').fill(String(tick))
    await snap('balance-review')
    for (const rate of rates) {
      await choose('rate', rate)
      for (const name of new Set(cases.map((c) => c.study.fixture.name))) {
        await choose('study', name)
        const current = cases.filter((c) => c.rate === rate && c.study.fixture.name === name)
        const t = Math.floor(current[0].study.duration * 0.6)
        await seek(t)
        const expected = current.flatMap((c) => c.rows.map((body) => body[t].hip[1]))
        const heights = await rows.locator('td:nth-child(2)').allTextContents()
        assert.equal(heights.length, expected.length)
        heights.forEach((h, i) => assert(Math.abs(+h - 1000 * expected[i]) < 0.06))
      }
    }
    const carry = cases.find(
      (c) =>
        c.rate === 1440 &&
        c.study.fixture.name === 'Balance · carry and return' &&
        c.balance === 'joints',
    )
    await choose('study', carry.study.fixture.name)
    await page.selectOption('#metric', { index: 6 })
    const box = await page.locator('#plot').boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    const tick = Number(await page.inputValue('#seek'))
    assert(Math.abs(tick - carry.study.duration / 2) <= 1)
    const height = Number(await rows.last().locator('td:nth-child(2)').innerText())
    assert(Math.abs(height - carry.heights[tick].at(-1) * 1000) < 0.06)
    assert(await page.locator('#load').isVisible())
    const final = Number(await rows.last().locator('td:nth-child(4)').innerText())
    assert.equal(final, Math.round(carry.heights.at(-1).at(-1) * 1000))
    const watch = new URL(await page.locator('#watch').evaluate((a) => a.href))
    const params = new URLSearchParams(watch.hash.slice(1))
    assert.equal(params.get('tick'), '0')
    assert.equal(params.get('balance'), 'joints')
    await snap('balance-carry')
    await choose('study', 'Balance · step and stop')
    assert(await page.locator('#load').isHidden())
    assert.equal(await page.locator('#metric').evaluate((s) => s.selectedIndex), 0)
    await page.selectOption('#metric', { index: 5 })
    await seek(111)
    await page.setViewportSize({ width: 390, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await snap('balance-review-narrow')
    await page.setViewportSize({ width: 1440, height: 900 })
    await rows.last().locator('a').click()
    await page.waitForSelector('body[data-ready=true] #actor')
    assert.equal(await page.inputValue('#actor'), '2')
    assert.equal(await page.inputValue('#time'), '111')
    assert.equal(await page.evaluate(() => palace.run.w.spec.substeps), 24)
    assert.equal(await page.evaluate(() => palace.run.w.fixture.people[2].balance), 'joints')
    await snap('balance-step')
    console.log(
      'All measurements matched the source traces. The replay opened at the chosen actor, tick and rate.',
    )
  },
  1440,
  900,
  'Balance.html',
)
