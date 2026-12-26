import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const report = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      fixture.residents.push({ ...fixture.residents[1], role: 'Guest' })
      const other = fixture.setting.stations[1]
      other.x = 12.55
      fixture.setting.stations.push({ ...other, x: 13.45, id: 'c', voice: 'three' })
      function run(first, mask) {
        const trial = dayScene({ ...fixture, pacedSpeech: true, voiceMemory: true })
        trial.setup.panels.push({
          x: 13,
          z: -11.45,
          y: 0,
          width: 5,
          depth: 0.07,
          height: 2.6,
          loss: mask ? 62 : 4,
        })
        const s = openShared(eyes, trial, {
          turns: [7, 6, 6],
          decisionTicks: 390,
          intervalTicks: 60,
          openingOnly: true,
          coordinated: true,
        })
        const requests = [],
          history = []
        for (;;) {
          const a = s.advance(520)
          history.push(...a.samples[0])
          for (const event of a.arrivals) {
            if (event.seat === 0) requests.push(event)
            const text =
              event.packet.tick === 0 && event.seat === first
                ? 'Return! Silver!'
                : event.packet.tick === 300 && event.seat === 1
                  ? 'Ready!'
                  : null
            s.finishTurn(event, {
              action: null,
              speech: text ? { text, volume: 'call' } : null,
              reconsiderAfterSeconds: 1,
            })
          }
          // The screen stays opaque throughout. Only sound transmission changes.
          if (a.tick === 180) s.snapshot().panels.at(-1).loss = 4
          if (a.done) break
        }
        s.finish()
        return { requests, history }
      }
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
      const compare = (mask) => {
        const a = run(1, mask),
          b = run(2, mask)
        const lines = (list) => list.filter((e) => e.words)
        const traces = (list) => lines(list).map((e) => [e.tick, e.words, e.similarVoiceAt ?? null])
        const ears = (list) => list.flatMap((r) => r.packet.sensations).filter((e) => e.words)
        const strip = (list) =>
          JSON.parse(JSON.stringify(list, (k, v) => (k === 'similarVoiceAt' ? undefined : v)))
        return {
          mask,
          ticks: a.requests.map((e) => e.packet.tick),
          samples: traces(a.history),
          other: traces(b.history),
          requestWords: traces(ears(a.requests)),
          match: a.requests.map((r, i) => same(r, b.requests[i])),
          identical: same(a, b),
          onlyResemblance: same(strip(a), strip(b)),
          anonymous: lines(a.history).every((e) => !e.speaker && !e.actor && !e.voice),
        }
      }
      return [compare(false), compare(true)]
    },
    { setting, residents },
  )
  console.log(JSON.stringify(report))
  for (const pair of report) {
    assert.deepEqual(pair.ticks, [0, 60, 120, 180, 240, 300, 360])
    assert.ok(pair.anonymous)
    assert.ok(pair.onlyResemblance, 'Evidence outside voice resemblance changed')
    assert.equal(pair.identical, pair.mask)
    assert.deepEqual(pair.match, [true, true, true, true, true, true, pair.mask])
    assert.equal(pair.other.at(-1)[2], null)
    assert.equal(pair.samples.at(-1)[2], pair.mask ? null : pair.samples[1][0])
    assert.equal(pair.requestWords.at(-1)[2], pair.mask ? null : pair.samples[1][0])
  }
})
