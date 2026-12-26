import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const { results, shots } = await page
    .evaluate(
      async (fixture) => {
        const { openShared } = await import('/src/agent/shared.ts')
        const { Eyes } = await import('/src/perception/eyes.ts')
        const { loadModel, v } = await import('/src/motion/rig.ts')
        const { dayScene } = await import('/src/day/room.ts')
        const { paper, stone } = await import('/src/content/reach.ts')
        const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
        const shots = {}
        const trial = (text, base, screen, stale = false) => {
          const spec = dayScene({ ...fixture, pacedSpeech: true })
          const s = spec.setup
          const at = { x: 13, y: 1.015, z: -10.22 }
          const top = { ...at, y: at.y + base.height }
          s.items = [
            { ...base, marks: [], width: 0.218, depth: 0.138, location: { at } },
            {
              id: 'tool',
              shape: 'cylinder',
              label: 'writing implement',
              width: 0.016,
              depth: 0.016,
              height: 0.136,
              kg: 0.026,
              grip: 0.016,
              color: 0x62431e,
              anchor: { x: 0, y: 0.067, z: 0 },
              pigment: { units: 8, color: 0x251008 },
              location: { owner: 'a', hand: 'right' },
            },
          ]
          Object.assign(s.people[0], { x: 12.877, z: -9.76, gaze: { pitch: 0.86, yaw: -0.26 } })
          Object.assign(s.people[1], {
            x: 13.63,
            z: -9.65,
            yaw: Math.PI + 0.75,
            gaze: { pitch: 0.73, yaw: 0 },
          })
          if (screen)
            s.panels.push({
              x: 13.26,
              z: -9.91,
              y: 0,
              width: 0.028,
              depth: 0.85,
              height: 2.12,
              loss: 2,
            })
          const view = openShared(eyes, spec, {
            turns: [2, 4],
            decisionTicks: 350,
            intervalTicks: 100,
            writing: true,
            detailOnRequest: true,
            coordinated: true,
            openingOnly: true,
          })
          const request = [],
            seen = [],
            grip = []
          const answer = (action = null, speech = null) => ({
            action,
            speech,
            reconsiderAfterSeconds: 0.5,
          })
          const first = view.advance(0)
          const [writer, reader] = first.arrivals
          request.push(reader)
          seen.push(...first.samples[1])
          view.finishTurn(reader, answer())
          view.observe(writer)
          const next = view.advance(10)
          const fresh = next.arrivals[0]
          seen.push(...next.samples[1])
          eyes.stage.eyes(eyes.camera, view.snapshot().people[0])
          const uv = v(top.x, top.y, top.z).project(eyes.camera)
          const selected = stale ? writer : fresh
          const result = view.finishTurn(
            fresh,
            answer(
              {
                action: 'write',
                size: 0.042,
                hand: 'right',
                text,
                frame: selected.packet.targets.at(-1).frame,
                uv: [0.5 + uv.x / 2, 0.5 - uv.y / 2],
              },
              { text: 'Here.', volume: 'normal' },
            ),
          )
          for (;;) {
            const pulse = view.advance(600)
            seen.push(...pulse.samples[1])
            for (const a of pulse.arrivals) {
              if (a.seat === 1) request.push(a)
              if (a.kind === 'open' && a.packet.tick >= 300) view.observe(a)
              else view.finishTurn(a, answer())
            }
            if (pulse.done) break
          }
          const { archive } = view.finish()
          if (!screen && !stale && base === paper && text === '东门') {
            shots.reader = request.at(-1).packet.images.at(-1).png
          }
          for (const { state } of archive.moments) {
            const p = state.people[0]
            if (state.tick >= 90 && state.tick <= 170 && p.active?.writing) {
              eyes.stage.pose(state)
              const hand = eyes.stage.rigs.get(p.id).world('Grip_R', v())
              const target = p.active.contactAt
              grip.push(hand.distanceTo(v(target.x, target.y, target.z)))
            }
          }
          if (!screen && !stale && text === '东门') {
            for (const [time, name] of [
              [120, 'during'],
              [310, 'after'],
              [0, 'blank'],
            ]) {
              const state = archive.moments.find((m) => m.state.tick === time).state
              eyes.arrange(state)
              shots[base.id + '-' + name] = eyes.detailed(state, state.people[0], 800 + time).png
            }
          }
          return {
            request,
            seen,
            grip,
            motion: result.result.motion,
            marks: view.snapshot().items[0].marks,
            fail: archive.effects.filter((e) => e.kind === 'fail'),
            times: archive.effects.filter((e) => e.kind === 'mark').map((e) => e.tick),
          }
        }
        const results = []
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
        for (const screen of [false, true])
          for (const base of [paper, stone]) {
            const a = trial('东门', base, screen),
              b = trial('西门', base, screen)
            results.push({
              screen,
              surface: base.id,
              sameRequests: same(a.request, b.request),
              sameStreams: same(a.seen, b.seen),
              firstChange: a.seen.find((e, i) => !same(e, b.seen[i]))?.tick,
              openings: a.request.map((r) => r.packet.tick),
              words: a.request.flatMap((r) =>
                r.packet.sensations.filter((e) => e.words).map((e) => e.words),
              ),
              available: a.request.every((r) => r.packet.actions.includes('write')),
              letters: [a, b].map((x) => x.marks.map((g) => g.char).join('')),
              times: a.times,
              grip: a.grip,
              failed: a.fail,
            })
          }
        const stale = trial('AB', paper, false, true)
        return { results, shots, stale: stale.motion === 'rejected' && stale.marks.length === 0 }
      },
      { setting, residents },
    )
    .then((data) => {
      assert.ok(data.stale)
      return data
    })
  const dir = 'test-results/day/views/'
  await mkdir(dir, { recursive: true })
  for (const [key, url] of Object.entries(shots))
    await writeFile(dir + 'ink-' + key + '.png', Buffer.from(url.split(',')[1], 'base64'))
  console.log(JSON.stringify(results))
  for (const c of results) {
    assert.ok(c.available)
    assert.deepEqual(c.words, ['Here.'])
    assert.equal(c.sameRequests, c.screen)
    assert.equal(c.sameStreams, c.screen)
    if (!c.screen) assert.ok(c.firstChange >= 129 && c.firstChange <= 310)
    assert.deepEqual(c.letters, ['东门', '西门'])
    assert.deepEqual(c.times, [129, 175])
    assert.deepEqual(c.openings, [0, 100, 200, 300, 310])
    assert.ok(c.grip.length >= 8 && Math.max(...c.grip) < 0.012)
    assert.deepEqual(c.failed, [])
  }
})
