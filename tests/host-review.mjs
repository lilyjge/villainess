// Open an exported experiment with all networking disabled and verify the
// evidence controls, action marks and links back to gallery recordings.
import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const directory = process.argv[2] ?? 'test-results/autonomy'
const baseline = JSON.parse(await readFile(join(directory, 'baseline.json'), 'utf8'))
const browser = await chromium.launch({ headless: true, channel: 'chromium' })
try {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 1360, height: 960 },
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (req) => {
    if (!req.url().startsWith('file:')) errors.push('Unexpected network request')
  })
  await page.goto(pathToFileURL(join(directory, 'review.html')).href)
  assert.deepEqual(errors, [])
  assert.equal(await page.locator('#pick option').count(), baseline.trials.length)
  await mkdir('test-results/experiments', { recursive: true })
  async function checkView() {
    await page.evaluate(async () => {
      await Promise.all([...document.images].map((im) => im.decode()))
      if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow')
    })
  }
  await checkView()
  if (baseline.trials.filter((t) => t.scene.task === 'inspect').length === 2) {
    assert.deepEqual(
      await page
        .locator('#inspection img')
        .evaluateAll((images) => images.map((im) => im.naturalWidth)),
      [448, 896],
    )
  }
  await page.screenshot({ path: 'test-results/experiments/desktop.png' })
  for (const [i, trial] of baseline.trials.entries()) {
    await page.selectOption('#pick', String(i))
    await checkView()
    assert.equal(await page.locator('article').count(), trial.steps.length)
    assert.equal(
      await page.locator('i').count(),
      trial.steps.filter((step) => step.answer.action.uv).length,
    )
    assert.equal(await page.locator('#archive').getAttribute('href'), trial.archive)
    assert.equal(
      await page.locator('#other').isVisible(),
      !!baseline.comparison?.pairs.some((p) => p.name === trial.name),
    )
    assert((await readFile(join(directory, trial.archive), 'utf8')).includes('"witnesses"'))
    if (trial.context) {
      assert.equal(await page.locator('#results a').count(), baseline.trials.length)
      assert.equal(
        await page.locator('article img').count(),
        trial.steps.reduce((n, s) => n + s.input.images.length + 1, 0),
      )
      const table = page.locator('#trials .records')
      await page.locator('#trials > details > summary').click()
      assert.equal(await table.locator('tr').count(), trial.steps.length + 1)
      await checkView()
      await table.locator('td.active a').last().click()
      assert.equal(new URL(page.url()).hash, '#turn-' + (trial.steps.length - 1))
      assert.equal(await page.locator('#pick').inputValue(), String(i))
      const alternatives = page.locator('#trials nav button:enabled')
      assert.equal(
        await alternatives.count(),
        baseline.trials.filter((t) => t.group === trial.group).length - 1,
      )
      if (await alternatives.count()) {
        await alternatives.first().click()
        const match = baseline.trials[+(await page.locator('#pick').inputValue())]
        assert.equal(match.group, trial.group)
        assert.notEqual(match.context, trial.context)
        assert.deepEqual(match.steps[0], trial.steps[0])
        await page.locator(`#results a[data-index="${i}"]`).click()
        assert.equal(await page.locator('#pick').inputValue(), String(i))
      }
    } else if (await page.locator('#match').isEnabled()) {
      await page.click('#match')
      assert.notEqual(await page.locator('#pick').inputValue(), String(i))
      await page.click('#match')
      assert.equal(await page.locator('#pick').inputValue(), String(i))
    }
  }
  if (baseline.comparison && !baseline.models.includes('recorded')) {
    const links = page.locator('#paired a')
    assert.equal(await links.count(), baseline.comparison.pairs.length)
    const example = baseline.comparison.pairs.at(-1)
    await links.last().click()
    const original = await page.locator('#pick').inputValue()
    assert.equal(baseline.trials[+original].name, example.name)
    await page.click('#other')
    await page.waitForURL('**/review.html#' + example.name)
    await checkView()
    assert.equal(
      await page.locator('#archive').getAttribute('href'),
      'archives/' + example.name + '.json',
    )
    await page.click('#other')
    await page.waitForURL(pathToFileURL(join(directory, 'review.html')).href + '#' + example.name)
    assert.equal(await page.locator('#pick').inputValue(), original)
  }
  await page.setViewportSize({ width: 390, height: 830 })
  await checkView()
  if (baseline.trials[0]?.context) {
    for (const [i] of baseline.trials.entries()) {
      await page.selectOption('#pick', String(i))
      await checkView()
    }
  }
  await page.screenshot({ path: 'test-results/experiments/phone.png', fullPage: true })
  assert.deepEqual(errors, [])
  console.log('Offline review, full-size images, action points, pairs and narrow layout passed.')
} finally {
  await browser.close()
}
