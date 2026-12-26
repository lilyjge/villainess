// Control the two people through their own frames. Geometry locates the
// test pixel only. The action receives no item id, world point or other eye.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/carry.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { runs, pictures } = await page.evaluate(
    async ({ setting, residents }) => {
      const { dayScene } = await import('/src/day/room.ts')
      const { openShared } = await import('/src/agent/shared.ts')
      const { stone, paper } = await import('/src/content/reach.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { carriedBox } = await import('/src/world/geometry.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const pictures = {}
      function run(top, mode) {
        const trial = dayScene({
          setting,
          residents,
          carryLoads: true,
          interoception: true,
          lowReach: true,
          followHand: true,
          pacedSpeech: true,
          balanced: true,
          planted: true,
          timedOffers: true,
        })
        const layout = trial.setup
        layout.items[1] = { ...top, location: layout.items[1].location }
        if (mode === 'screen')
          layout.panels.push({
            x: 0,
            z: -0.174,
            y: 1.017,
            width: 2.2,
            depth: 0.032,
            height: 1.8,
            loss: 33,
            finish: 'lattice',
          })
        const view = openShared(eyes, trial, {
          turns: [3, 3],
          decisionTicks: 340,
          intervalTicks: 150,
          horizon: 505,
          coordinated: true,
          openingOnly: true,
          approach: true,
        })
        const tone = [],
          trace = [],
          shots = [],
          aims = []
        let max = 0,
          level = 0,
          jump = 0,
          held = 0
        let before
        for (let i = 0; i < 1200; i++) {
          const pulse = view.advance(i)
          const s = view.snapshot(),
            [board, upper] = s.items
          trace.push(...pulse.samples[1])
          eyes.stage.pose(s)
          const [base, load] = eyes.stage.loads.map((g) => g.position)
          if (before && [73, 373].includes(s.tick))
            jump = Math.max(jump, before[0].distanceTo(base), before[1].distanceTo(load))
          before = [base.clone(), load.clone()]
          const physical = carriedBox(s, board)
          if (physical) {
            max = Math.max(max, base.distanceTo(v(physical.x, physical.y, physical.z)))
            level = Math.max(level, load.distanceTo(base.clone().add(v(0, board.height, 0))))
            held++
          }
          for (const event of pulse.arrivals) {
            const { seat, packet } = event
            const now = packet.tick,
              p = s.people[seat]
            const aim = (point, action) => {
              eyes.stage.eyes(eyes.camera, p)
              const screen = point.clone().project(eyes.camera)
              const uv = [0.5 + screen.x / 2, 0.5 - screen.y / 2],
                frame = packet.targets[0].frame
              const hit = eyes.projections.at(p.id, frame, uv)
              aims.push({ uv, error: hit ? point.distanceTo(v(hit.x, hit.y, hit.z)) : null })
              return { action, frame, uv, hand: 'right' }
            }
            if (seat === 1) tone.push(event)
            if (top === stone && [0, 300].includes(now)) {
              pictures[mode + '-' + seat + '-' + now] = packet.images.at(-1).png
            }
            let action = null,
              speech = null
            if (seat === 0 && now === 0) action = aim(v(0.087, 1.05, 0.156), 'reach')
            if (seat === 0 && now === 150) {
              action = {
                action: 'offer',
                hand: 'right',
                extend: [-0.123, 1.22, 0.5],
                holdSeconds: 8,
              }
              speech = { volume: 'normal', text: 'Here.' }
            }
            if (seat === 1 && now === 300 && ['all', 'one'].includes(mode)) {
              const point =
                mode === 'all'
                  ? base.clone().add(v(-0.1, board.height, -0.066))
                  : load.clone().add(v(0, upper.height, -0.02))
              action = aim(point, 'accept')
            }
            view.finishTurn(event, { action, speech, reconsiderAfterSeconds: 1 })
            shots.push([seat, now])
          }
          if (pulse.done) break
        }
        const { archive } = view.finish()
        return {
          trace: JSON.stringify([tone, trace]),
          info: {
            mode,
            top: top.id,
            aims,
            held,
            max,
            level,
            jump,
            shots,
            transfers: archive.effects
              .filter((e) => e.kind === 'transfer')
              .map((e) => [e.tick, e.item, e.to.owner, e.via]),
            fail: archive.effects.filter((e) => e.kind === 'fail').map((e) => [e.tick, e.why]),
          },
        }
      }
      const runs = []
      for (const mode of ['all', 'one', 'decline', 'screen']) {
        const a = run(stone, mode),
          b = run(paper, mode)
        runs.push({ mode, same: a.trace === b.trace, a: a.info, b: b.info })
      }
      return { runs, pictures }
    },
    { setting, residents },
  )
  for (const [name, png] of Object.entries(pictures))
    await writeFile(dir + '/cargo-' + name + '.png', Buffer.from(png.split(',')[1], 'base64'))
  for (const r of runs) console.log(JSON.stringify(r))
  for (const { mode, same, a, b } of runs) {
    assert.equal(same, mode === 'screen')
    for (const t of [a, b]) {
      assert.ok(t.aims.every((p) => p.error !== null && p.error < 0.006))
      assert.deepEqual(t.fail, [])
      assert.ok(t.max < 0.003 && t.jump < 0.003 && t.level < 0.00001 && t.held >= 299)
      assert.deepEqual(t.transfers.slice(0, 2), [
        [73, 'board', 'a', undefined],
        [73, t.top, 'a', 'board'],
      ])
      assert.deepEqual(
        t.transfers.slice(2),
        mode === 'all'
          ? [
              [373, 'board', 'b', undefined],
              [373, t.top, 'b', 'board'],
            ]
          : mode === 'one'
            ? [[373, t.top, 'b', undefined]]
            : [],
      )
    }
  }
})
