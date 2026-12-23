// GPU-backed comparisons of complete, local decision packets. No live decisions.
import { closeViewer, privacyChecks, spectatorChecks } from './privacy.mjs'
import { reachChecks } from './reach.mjs'
import assert from 'node:assert/strict'
import { saveView, visualWorker } from './worker.mjs'
import { hearingChecks } from './hearing.mjs'
import { report } from './report.mjs'
import { writeFile } from 'node:fs/promises'

const metrics = {}
await visualWorker(async (page, { origin }) => {
  await page.evaluate(async () => {
    const { encode, structuredTouch } = await import('/src/perception/adapter.ts')
    const { replay } = await import('/src/perception/attention.ts')
    const { gates, gateProfiles, pointingHand } = await import('/src/content/gates.ts')
    function record(r, who) {
      const stream = r.channel(who).stream
      const selected = replay(JSON.parse(JSON.stringify(stream)))
      const actual = r.moments
        .flatMap((m) => m.witnesses)
        .filter((w) => r.world.state.people[w.seat].id === who)
      if (JSON.stringify(selected) !== JSON.stringify(actual.map((w) => w.selected)))
        throw Error('private replay diverged')
      const inputs = selected.map((s, i) => encode(s, actual[i].personal))
      const structured = selected.map((s, i) => encode(s, actual[i].personal, structuredTouch))
      return {
        inputs,
        structured,
        stream: stream.slice(),
        events: r.world.events.slice(),
        counts: { ...r.counts },
      }
    }
    async function rgba(png) {
      const im = new Image()
      im.src = png
      await im.decode()
      const ctx = new OffscreenCanvas(im.width, im.height).getContext('2d')
      ctx.drawImage(im, 0, 0)
      return ctx.getImageData(0, 0, im.width, im.height).data
    }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const withoutPixels = (inputs) =>
      JSON.stringify(inputs, (key, value) => (key === 'png' ? null : value))
    async function compare(a, b) {
      const left = a.inputs.flatMap((i) => i.images),
        right = b.inputs.flatMap((i) => i.images)
      const changed = []
      for (const [i, im] of left.entries()) {
        if (!right[i]) break
        const x = await rgba(im.png),
          y = await rgba(right[i].png)
        let n = 0
        for (let j = 0; j < x.length; j += 4)
          if (
            x[j] !== y[j] ||
            x[j + 1] !== y[j + 1] ||
            x[j + 2] !== y[j + 2] ||
            x[j + 3] !== y[j + 3]
          )
            n++
        changed.push(n)
      }
      return {
        changed,
        identical: same(a.inputs, b.inputs),
        sameStream: same(a.stream, b.stream),
        sameMetadata: withoutPixels(a.inputs) === withoutPixels(b.inputs),
        sameEvents: same(a.events, b.events),
        times: [a, b].map((t) => t.inputs.map((i) => [i.tick, ...i.images.map((x) => x.tick)])),
      }
    }
    function gate(side, screen = false, away = false, identity = 'guide') {
      const setup = gates(screen, away)
      setup.people[1].id = identity
      const r = start(setup, { profiles: gateProfiles })
      r.capture()
      r.world.enqueue(identity, { action: 'point', hand: pointingHand(side), ticks: 40 })
      r.world.say(identity, { text: 'This way.', volume: 'normal' })
      r.advance(70)
      return record(r, 'observer')
    }
    Object.assign(window, { compare, gate, record })
  })
  for (const variant of ['visible', 'hidden', 'away', 'identity']) {
    const { diff, words, counts, frames } = await page.evaluate(async (key) => {
      const args = [key === 'hidden', key === 'away']
      const a = gate('left', ...args),
        b = key === 'identity' ? gate('left', ...args, 'secret') : gate('right', ...args)
      const last = a.inputs.at(-1)
      return {
        diff: await compare(a, b),
        words: last.sensations[0]?.words,
        counts: a.counts,
        frames: [last.images[0].png, b.inputs.at(-1).images[0].png, last.images.at(-1).png],
      }
    }, variant)
    metrics[variant] = diff
    console.log(variant, JSON.stringify(diff))
    assert.equal(words, 'This way.')
    assert.equal(counts.calls + counts.retries, 0)
    assert(diff.sameMetadata, variant + ' leaked direction through metadata')
    if (variant === 'visible') {
      assert.deepEqual(diff.times[0], [
        [0, 0],
        [50, 20, 50],
      ])
      assert(diff.changed[1] > 400 && diff.changed[0] === 0 && diff.changed[2] === 0)
    } else {
      assert(diff.identical && diff.sameStream && diff.changed.every((n) => n === 0))
      if (variant !== 'identity')
        assert.deepEqual(diff.times[0], [
          [0, 0],
          [50, 50],
        ])
    }
    for (const [i, png] of frames.entries())
      await saveView(variant + '-' + ['left', 'right', 'later'][i], png)
  }
  metrics.reach = await reachChecks(page)
  metrics.privacy = await privacyChecks(page)
  metrics.hearing = await hearingChecks(page)
  metrics.spectator = await spectatorChecks(page)
  metrics.closedViewer = await closeViewer(page, origin)
})
await writeFile('test-results/senses/comparison.json', JSON.stringify(metrics, null, 2) + '\n')
await report(metrics)
