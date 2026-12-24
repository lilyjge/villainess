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
  const recorded = baseline.models.includes('recorded')
  if (baseline.continuous && recorded)
    assert.match(await page.locator('#context').innerText(), /No model was called/)
  async function checkPanels() {
    if (!baseline.continuous) return
    const tabs = page.locator('#compare button')
    const count = await tabs.count()
    assert(count > 0)
    for (let i = 0; i < count; i++) {
      await tabs.nth(i).click()
      assert.equal(await tabs.nth(i).getAttribute('aria-pressed'), 'true')
      assert((await page.locator('#matrix tr').count()) > 1)
      if ((await tabs.nth(i).innerText()) === 'Interruptions') {
        const live = baseline.trials.filter(
          (t) => t.delivery?.liveInterruption && t.delivery.pending,
        )
        const labels = await page.locator('#matrix tr td:nth-child(2)').allTextContents()
        assert.equal(labels.filter((label) => label === 'Live').length, recorded ? 0 : live.length)
      }
      const links = page.locator('#matrix a')
      if (await links.count()) {
        const target = links.first()
        await target.click()
        assert.equal(
          await page.locator('#pick').inputValue(),
          await target.getAttribute('data-index'),
        )
      }
      await checkView()
    }
    await tabs.first().click()
  }
  if (baseline.trials.filter((t) => t.scene.task === 'inspect').length === 2) {
    assert.deepEqual(
      await page
        .locator('#inspection img')
        .evaluateAll((images) => images.map((im) => im.naturalWidth)),
      [448, 896],
    )
  }
  await page.screenshot({ path: 'test-results/experiments/desktop.png' })
  await checkPanels()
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
    if (trial.continuous) {
      if (recorded) assert(!(await page.locator('#trials').innerText()).includes('Live request'))
      const stale = trial.steps.filter((s) => s.outcome.stale).length
      assert.equal(await page.locator('article.rejected').count(), stale)
      assert.equal(await page.locator('.intervals a.rejected').count(), stale)
      assert.equal(await page.locator('.intervals a').count(), trial.steps.length)
      assert.equal(
        await page.locator('article img').count(),
        trial.steps.reduce((n, s) => n + s.input.images.length + 1, 0),
      )
      await page.locator('.intervals a').last().click()
      assert.equal(new URL(page.url()).hash, '#turn-' + (trial.steps.length - 1))
      if (await page.locator('#match').isEnabled()) {
        await page.click('#match')
        const match = baseline.trials[+(await page.locator('#pick').inputValue())]
        if (trial.scene.task !== 'late')
          assert.equal(match.steps[0].receipt, trial.steps[0].receipt)
        await page.click('#match')
        assert.equal(await page.locator('#pick').inputValue(), String(i))
      }
    } else if (trial.delivery) {
      assert.equal(await page.locator('#deliveries a').count(), baseline.trials.length)
      assert.equal(await page.locator('#trials nav a').count(), trial.steps.length)
      assert.equal(
        await page.locator('article .notes').count(),
        trial.steps.reduce((n, s) => n + !!s.input.plans.length + !!s.answer.changes.length, 0),
      )
      if (await page.locator('#match').isEnabled()) {
        await page.click('#match')
        const match = baseline.trials[+(await page.locator('#pick').inputValue())]
        assert.equal(match.group, trial.group)
        assert.equal(match.scene.destination, trial.scene.destination)
        assert.notEqual(match.scene.interrupt, trial.scene.interrupt)
        await page.locator('#deliveries a').nth(i).click()
        assert.equal(await page.locator('#pick').inputValue(), String(i))
      }
    } else if (trial.context) {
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
  await checkPanels()
  if (baseline.trials[0]?.context || baseline.trials[0]?.delivery || baseline.continuous) {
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
