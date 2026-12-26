// Recheck the local study as a reader would. The browser cannot call a provider.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { measure } from './social-visibility.mjs'

const directories = process.argv.slice(2)
if (!directories.length) directories.push('test-results/social/controls')
execFileSync('.venv/bin/python', ['-B', '-m', 'tests.social_account', ...directories], {
  stdio: 'inherit',
})

async function review(page, root, trials) {
  const url = pathToFileURL(join(root, 'review.html')).href
  await page.goto(url)
  assert.equal(await page.locator('#trial option').count(), trials.length)
  let calls = 0,
    sources = 0
  for (const t of trials) {
    await page.selectOption('#trial', t.name)
    assert.equal(await page.locator('#stop').isVisible(), Boolean(t.stop))
    if (t.account) {
      assert.match(await page.locator('#score').textContent(), /after dark/i)
      assert.match(await page.locator('#score').textContent(), /before noon/i)
    }
    assert.equal(await page.locator('#archive').getAttribute('href'), t.archive)
    assert.deepEqual(
      await page.locator('#knowledge h3').allTextContents(),
      t.actors.map((a) => a.role),
    )
    if (t.visibility) {
      assert.equal(await page.locator('#score .ref').count(), t.visibility.length)
      const finals = t.actors[0].calls.filter((c) => c.choice?.finish)
      const cards = page.locator('.reactions article')
      assert.equal(await cards.count(), finals.length)
      for (const [i, c] of finals.entries()) {
        const text = await cards.nth(i).textContent()
        assert(text.includes(c.choice.finish.thought || 'No thought recorded.'))
      }
      if (t.name === 'bow-clear-lowered') {
        await cards.last().locator('button').click()
        assert.equal(
          await page.locator('#response').textContent(),
          'Decision at tick ' + finals.at(-1).answer,
        )
        await page.evaluate(() => scrollTo(0, 0))
        await page.screenshot({ path: join(root, 'bow.png'), fullPage: true })
      }
    }
    if (t.name === 'handoff' && t.speed === 1)
      assert.match(await page.locator('.distance').textContent(), /42 mm/)
    for (const a of t.actors) {
      await page.locator('#lanes .lane > button').nth(a.seat).click()
      const frames = new Map(a.history.filter((h) => h.src).map((h) => [h.frame, h.src]))
      for (const [i, c] of a.calls.entries()) {
        await page.selectOption('#call', String(i))
        const current = await page.evaluate(async () => {
          const $ = (id) => document.getElementById(id)
          const images = Array.from($('views').querySelectorAll('img'))
          await Promise.all(images.map((img) => img.decode()))
          const refs = []
          for (const b of $('sources').querySelectorAll('button')) {
            b.click()
            refs.push(JSON.parse($('source').querySelector('pre').textContent))
            $('close').click()
          }
          return {
            role: $('role').textContent,
            refs,
            urls: images.map((img) => img.getAttribute('src')),
            packet: JSON.parse($('request').textContent).packet,
            answer: JSON.parse($('reply').textContent),
            active: document.querySelectorAll('#lanes .track button[aria-pressed="true"]').length,
            width: document.documentElement.scrollWidth - innerWidth,
          }
        })
        assert.equal(current.role, a.role + ' · tick ' + c.packet.tick)
        assert.equal(current.active, 1)
        assert.equal(current.width, 0)
        assert.deepEqual(current.packet, c.packet)
        assert.deepEqual(current.answer, c.choice)
        assert.deepEqual(
          current.urls,
          c.packet.images.map((im) => frames.get(im.frame)),
        )
        assert.equal(current.refs.length, c.packet.availableSources.length)
        for (const [j, ref] of c.packet.availableSources.entries()) {
          const entry = current.refs[j]
          if (ref === 'goal') assert.deepEqual(entry, c.packet.personal)
          else if (ref === 'self') assert.deepEqual(entry, c.packet.self)
          else if (ref.startsWith('plan:')) {
            const prior = a.history
              .filter((r) => r.id === ref && Number(r.turn.split(':')[1]) < c.serial)
              .at(-1)
            assert.deepEqual(entry, prior)
          } else
            assert.deepEqual(
              entry,
              a.history.find((r) => r.ref === ref),
            )
          sources++
        }
        calls++
      }
    }
  }
  const name = 'promise-account-green'
  const clerk = trials.find((t) => t.name === name)?.actors[2]
  if (clerk) {
    const index = clerk.calls.length - 1
    await page.goto(url + '#' + name + '/2/' + index)
    await page.waitForFunction((i) => document.getElementById('call').selectedIndex === i, index)
    assert.equal(await page.locator('#trial').inputValue(), name)
    assert.equal(
      await page.locator('#lanes .lane > button[aria-pressed=true]').textContent(),
      'Clerk',
    )
    await page.locator('#prev').click()
    await page.locator('#next').click()
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: join(root, 'desktop.png'), fullPage: true })
    await page.locator('#views button').first().click()
    const thumb = await page.locator('#views img').first().getAttribute('src')
    assert.equal(await page.locator('#source img').getAttribute('src'), thumb)
    await page.locator('#close').click()
    await page.locator('#knowledge article').last().locator('button.ref').first().click()
    assert.match(await page.locator('#event').textContent(), /^Clerk · sense:/)
    await page.keyboard.press('Escape')
    await page.locator('#match').click()
    assert.equal(await page.locator('#trial').inputValue(), 'promise-neither-green')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(url + '#' + name + '/2/' + index)
    await page.waitForFunction(
      () => document.getElementById('trial').value === 'promise-account-green',
    )
    await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: join(root, 'mobile.png'), fullPage: true })
    for (const t of trials) {
      await page.selectOption('#trial', t.name)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        0,
        t.name,
      )
    }
  }
  console.log(root, calls, 'private calls and', sources, 'source references matched offline.')
}

async function gallery(page, root, trials) {
  await page.goto(pathToFileURL('dist/Palace.html').href)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  let checked = 0
  for (const t of trials) {
    const file = join(root, t.archive)
    const tape = JSON.parse(await readFile(file, 'utf8'))
    await page.evaluate(() => window.court.select(0))
    await page.setInputFiles('#file', file)
    await page.waitForFunction(
      () => !document.querySelector('#file').value && window.court.stats().counts === null,
    )
    for (const actor of t.actors) {
      const originals = new Map(actor.history.filter((h) => h.src).map((h) => [h.frame, h]))
      const views = tape.moments.flatMap((m) => m.witnesses.filter((w) => w.seat === actor.seat))
      assert.deepEqual(
        views.map((v) => v.selected.tick),
        actor.selected,
      )
      const frames = views.flatMap((w, i) =>
        w.selected.images.map((im, j) => ({ i, j, ...originals.get(im.frame) })),
      )
      const result = await page.evaluate(
        async ({ seat, frames }) => {
          const court = window.court
          if (!court.choose(seat)) throw Error('Missing witness')
          for (const { i, j, tick, src } of frames) {
            if (!court.seek(i, j) || court.stats().tick !== tick) throw Error('Wrong seek')
            if (
              !document.querySelector('#play').disabled ||
              !document.querySelector('#aim').disabled
            )
              throw Error('Replay allowed a command')
            const raw = atob(document.getElementById('picture').src.split(',')[1])
            const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
            const hash = await crypto.subtle.digest('SHA-256', bytes)
            const digest = Array.from(new Uint8Array(hash), (v) =>
              v.toString(16).padStart(2, '0'),
            ).join('')
            if (src !== 'frames/' + digest + '.png') throw Error('Wrong private image')
          }
          court.seek(0)
          court.latest()
          const { tick, items } = court.observe()
          return {
            tick,
            items,
            transfers: court.archive().effects.filter((e) => e.kind === 'transfer'),
          }
        },
        { seat: actor.seat, frames },
      )
      assert.equal(result.tick, actor.selected.at(-1))
      assert.deepEqual(result.items, t.items)
      assert.deepEqual(
        result.transfers,
        t.effects.filter((e) => e.kind === 'transfer'),
      )
      checked += frames.length
    }
  }
  console.log(root, trials.length, 'archives and', checked, 'private views matched after seeking.')
}

await visualWorker(async (worker, { browser }) => {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 1360, height: 900 },
  })
  const errors = []
  context.on('request', (r) => {
    if (!/^(file:|data:|blob:)/.test(r.url())) errors.push('Network request')
  })
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
  try {
    for (const root of directories) {
      await measure(worker, root)
      execFileSync('.venv/bin/python', ['-B', '-m', 'host.social_review', '--out', root], {
        stdio: 'inherit',
      })
      const { trials } = JSON.parse(await readFile(join(root, 'timeline.json'), 'utf8'))
      const a = await context.newPage()
      await review(a, root, trials)
      await a.close()
      const b = await context.newPage()
      await gallery(b, root, trials)
      await b.close()
    }
  } finally {
    await context.close()
    assert.deepEqual(errors, [])
  }
})
