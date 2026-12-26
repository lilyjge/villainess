import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const directory = process.argv[2] ?? 'test-results/embodiment/controls'
const { trials, comparisonTurns } = JSON.parse(
  await readFile(join(directory, 'timeline.json'), 'utf8'),
)
assert(trials.length > 0)
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push('External request')
  })
  page.on('pageerror', (e) => errors.push(e.message))
  const spatial =
    trials.find((t) => t.name.startsWith('screen-1-left-space')) ??
    trials.find((t) => t.settings.level === 'space')
  const hint = trials.find((t) => t.measures.reminded)
  const url = pathToFileURL(join(directory, 'review.html')).href
  for (const width of [1320, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('about:blank')
    if (comparisonTurns) {
      await page.goto(url)
      assert.equal(await page.locator('#matches tr').count(), 6)
      assert((await page.textContent('#scope')).includes(comparisonTurns + ' turns'))
      for (const t of trials) {
        await page.selectOption('#trial', t.name)
        assert.deepEqual(JSON.parse(await page.textContent('#measures')), t.measures)
        assert.equal(t.measures.turns, comparisonTurns)
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      console.log(width, 'px · all six matched turn windows passed')
      continue
    }
    await page.goto(url + '#' + spatial.name)
    assert.equal(await page.inputValue('#trial'), spatial.name)
    assert.equal(await page.locator('#trial option').count(), trials.length)
    await page.locator('#steps button').last().click()
    const call = spatial.calls.at(-1)
    await page.check('#grid')
    assert.equal(await page.locator('.grid span').count(), 49 * call.packet.images.length)
    assert.deepEqual(JSON.parse(await page.textContent('#packet')), call.packet)
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.screenshot({ path: join(directory, 'review-' + width + '.png') })
    assert((await page.textContent('#resolution')).includes('tick ' + call.answer))
    if (spatial.name === 'screen-1-left-space') {
      await page.getByRole('button', { name: 'screen-0-left-space' }).click()
      const peer = trials.find((t) => t.name === 'screen-0-left-space')
      assert.deepEqual(JSON.parse(await page.textContent('#packet')), peer.calls.at(-1).packet)
      await page.selectOption('#trial', 'revisit-space')
      assert((await page.textContent('#resolution')).includes('Private read'))
      await page.locator('#steps button').last().click()
      assert((await page.locator('figcaption').last().textContent()).includes('tick 0 · memory'))
      await page.selectOption('#trial', 'command-timeout')
      await page.locator('#steps button').last().click()
      assert((await page.textContent('#resolution')).includes('timeout'))
    }
    const posture = trials.find((t) => t.settings.level === 'body')
    await page.selectOption('#trial', posture.name)
    assert((await page.textContent('#posture')).includes('grip span'))
    await page.getByText('Private history including unselected samples').click()
    await page
      .locator('#past')
      .selectOption({ index: posture.samples.filter((s) => s.kind === 'sight').length - 1 })
    await page.evaluate(() => document.querySelector('#original').decode())
    await page.selectOption('#trial', hint.name)
    assert(
      (await page.textContent('#hint')).includes(
        hint.calls[0].packet.possiblyRelatedHearing.preview,
      ),
    )
    assert.equal(await page.locator('#grid').isVisible(), false)
    await page.locator('#matches tr[aria-current=false] button').first().click()
    assert.equal(await page.textContent('#hint'), '')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await page.locator('#matches tr[aria-current=true]').count(), 1)
    const c = trials.find((t) => t.settings.mode === 'C')
    await page.selectOption('#trial', c.name)
    assert.deepEqual(JSON.parse(await page.textContent('#orders')), c.orders)
    assert.equal(await page.getAttribute('#archive', 'href'), c.archive)
    console.log(
      width,
      'px · comparisons, private evidence, reminders, depth and command order passed',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
