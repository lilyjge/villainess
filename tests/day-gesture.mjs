// Same speech, different movement. Measure the observer's own gaze and
// compare whole private histories. Only the controls know the test side.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import fixture from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { results, photos } = await page.evaluate(
    async ({ fixture, residents }) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { World } = await import('/src/world/world.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const photos = {}
      function run(side, hand, mode, local) {
        const setting = structuredClone(fixture)
        setting.places.Bench.z = -9
        setting.room.tables = []
        setting.room.items = []
        setting.room.panels = [
          { x: 13, z: -14.88, y: 0, width: 7.8, height: 3.2, depth: 0.12, loss: 5 },
        ]
        Object.assign(setting.stations[0], {
          x: 13,
          z: -9,
          yaw: Math.PI,
          gaze: { yaw: 0, pitch: 0.06 },
        })
        Object.assign(setting.stations[1], {
          x: 13,
          z: -11.35,
          yaw: 0,
          gaze: { yaw: 0, pitch: 0.09 },
        })
        if (['cover', 'face', 'arm'].includes(mode))
          setting.room.panels.push({
            x: 13,
            z: -10.12,
            width: 7.8,
            depth: 0.08,
            loss: 3,
            y: mode === 'face' ? 1.46 : 0,
            height: mode === 'arm' ? 1.489 : 3.1,
          })
        const trial = dayScene({
          setting,
          residents,
          socialGaze: 'motion',
          pacedSpeech: true,
          responsive: true,
          balanced: true,
          eyeHead: true,
          planted: true,
        })
        const traces = [],
          gaze = [],
          changes = [],
          cues = []
        const original = eyes.projections.gestures.bind(eyes.projections)
        eyes.projections.gestures = (actor, frame, tick, heading) => {
          const seen = original(actor, frame, tick, heading)
          if (actor === 'b' && seen.length) cues.push([tick, seen.map((c) => c.side)])
          return seen
        }
        const watch = (s) => {
          const p = s.people[1]
          gaze.push([s.tick, p.gaze.yaw])
          if (p.glance?.indicated && changes.at(-1)?.tick !== p.glance.start) {
            changes.push({ tick: p.glance.start, yaw: p.glance.yaw })
            new World({ state: s, events: [] })
          }
        }
        // Facing each other reverses left and right on screen. Positive
        // side is the receiver's left, the sender's right.
        const uv = [side === 1 ? 0.795 : 0.205, 0.55]
        const speech = mode === 'quiet' ? null : { volume: 'normal', text: 'Here.' }
        let openings = []
        if (!local) {
          const session = openShared(eyes, trial, {
            turns: [1, 6],
            decisionTicks: 196,
            horizon: 220,
            intervalTicks: 30,
            approach: true,
            coordinated: true,
            openingOnly: true,
            gestureLooks: mode !== 'off' && 'dense',
            tracking: true,
          })
          for (let i = 0; i <= 300; i++) {
            const step = session.advance(i)
            const state = session.snapshot()
            watch(state)
            traces.push(...step.samples[1])
            for (const event of step.arrivals) {
              const { seat, packet } = event
              let action = null
              if (seat === 0) {
                const frame = packet.targets[0].frame
                action =
                  mode === 'head'
                    ? { action: 'look', frame, uv }
                    : { action: 'point', hand, frame, pointAt: uv }
              } else {
                if (mode === 'occupied' && packet.tick === 0)
                  action = {
                    action: 'point',
                    hand: 'right',
                    frame: packet.targets[0].frame,
                    pointAt: [0.5, 0.5],
                  }
                if (mode === 'first' && packet.tick === 0)
                  action = { action: 'point', hand: 'right' }
                openings.push(event)
                if ([30, 60, 90].includes(packet.tick) && hand === 'right')
                  photos[mode + '-' + side + '-' + packet.tick] = packet.images.at(-1).png
              }
              session.finishTurn(event, {
                action,
                speech: seat === 0 ? speech : null,
                reconsiderAfterSeconds: 0.5,
              })
            }
            if (step.done) break
          }
          const report = session.finish()
          if (report.archive.effects.some((e) => e.kind === 'fail' || e.kind === 'gap'))
            throw Error('failed request')
        } else {
          const r = new Rounds(residents, 109, setting)
          const { world } = r,
            s = world.state
          r.observe({
            arrange: (s) => eyes.arrange(s),
            projections: eyes.projections,
            listen(s, p, sector) {
              const pic = eyes.read(s, p, s.tick)
              const surface = eyes.projections.orient(p.id, s.tick, s.tick, sector)
              if (p.id === 'b') traces.push([s.tick, sector, pic, surface])
              return surface
            },
          })
          world.enqueue('b', { action: 'wait', ticks: 420 })
          const practice = new Practice(r)
          practice.guide(0)
          eyes.present(s, s.people[0], 2)
          if (!practice.point(eyes, uv, { action: 'point', hand })) throw Error('bad aim')
          if (speech) practice.use({ action: 'speak', speech })
          for (let t = 0; t <= 200; t++) {
            watch(s)
            practice.step()
          }
          const tape = practice.log.export(residents, setting)
          const replay = new Replay(tape)
          for (const [t, yaw] of gaze.toReversed()) {
            if (Math.abs(replay.at(t).people[1].gaze.yaw - yaw) > 1e-8)
              throw Error('replay eye drift ' + t)
          }
          if (s.people[1].paused) throw Error('kept waiting after the greeting')
        }
        eyes.projections.gestures = original
        return {
          input: JSON.stringify([openings, traces]),
          trace: {
            changes,
            cues,
            peak: Math.max(...gaze.map(([t, yaw]) => yaw * side)),
            end: gaze.at(-1),
            ticks: openings.map((e) => e.packet.tick),
            heard: openings.flatMap((e) =>
              e.packet.sensations.filter((x) => x.words).map((x) => x.words),
            ),
          },
        }
      }
      const results = []
      for (const local of [false, true])
        for (const mode of local
          ? ['voice', 'quiet', 'cover']
          : ['voice', 'quiet', 'cover', 'face', 'arm', 'head', 'occupied', 'first', 'off'])
          for (const hand of ['left', 'right']) {
            const a = run(1, hand, mode, local),
              b = run(-1, hand, mode, local)
            results.push({
              local,
              mode,
              hand,
              identical: a.input === b.input,
              left: a.trace,
              right: b.trace,
            })
          }
      return { results, photos }
    },
    { fixture, residents },
  )
  for (const [tag, png] of Object.entries(photos))
    await writeFile(dir + '/gesture-' + tag + '.png', Buffer.from(png.split(',')[1], 'base64'))
  for (const r of results) console.log(JSON.stringify(r))
  for (const { local, mode, identical, left, right } of results) {
    const expect = ['voice', 'quiet', 'first'].includes(mode)
    assert.equal(identical, mode === 'cover')
    assert.deepEqual(left.ticks, right.ticks)
    for (const t of [left, right]) {
      if (!local) assert.deepEqual(t.heard, mode === 'quiet' ? [] : ['Here.'])
      assert.equal(t.changes.length, expect ? 1 : 0)
      if (expect) {
        assert.ok(t.peak > 0.59 && Math.abs(t.end[1]) < 0.01)
        assert.ok(t.cues.length >= 2)
        if (mode === 'first') assert.ok(t.changes[0].tick > 60)
      }
    }
  }
})
