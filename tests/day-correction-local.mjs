import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import fixture from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const checks = await page.evaluate(
    async ({ fixture, residents }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const rows = []
      for (const scale of [2, 3, 4]) {
        const setting = structuredClone(fixture)
        const [a, b] = setting.stations
        Object.assign(a, { x: 12.877, z: -9.76, gaze: { yaw: -0.21, pitch: 0.83 } })
        Object.assign(b, { x: 13.123, z: -10.84, gaze: { yaw: -0.21, pitch: 0.83 } })
        const load = setting.room.items[0]
        Object.assign(load, { width: 0.115, depth: 0.083, height: 0.016, color: 0x26c130 })
        load.location.at.z = -10.3
        const run = new Rounds(residents, 109, setting)
        const w = run.world,
          s = w.state,
          [giver, p] = s.people
        const at = { ...load.location.at, y: load.location.at.y + load.height }
        if (
          !w.enqueue(
            giver.id,
            { action: 'slide', hand: 'right', at, delta: { x: 0.16, z: 0 } },
            { action: 'wait', ticks: 300 },
          )
        )
          throw Error('slide')
        const c = new Practice(run)
        c.guide(1)
        eyes.arrange(s)
        while (s.tick < 65) c.step()
        const take = () => c.point(eyes, uv, { action: 'reach', hand: 'right' })
        eyes.present(s, p, scale)
        const pt = v(at.x, at.y, at.z - 0.02).project(eyes.camera)
        const uv = [0.5 + pt.x / 2, 0.5 - pt.y / 2]
        c.step()
        if (take()) throw Error('stale frame')
        eyes.present(s, p, scale)
        if (!take()) throw Error('visible aim rejected')
        const states = []
        while (s.tick < 210) {
          if (scale === 4 && s.tick === 103) c.use({ action: 'stop' })
          states.push(structuredClone(s))
          c.step()
        }
        const tape = c.log.export(residents, setting)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (const state of states.reverse()) {
          if (JSON.stringify(replay.at(state.tick)) !== JSON.stringify(state))
            throw Error('seek ' + state.tick)
        }
        rows.push({
          scale,
          updated: states.some((x) => x.people[1].active?.correction),
          transfers: w.events.filter((e) => e.kind === 'transfer').map((e) => e.tick),
          owner: s.items[0].location.owner,
        })
      }
      return rows
    },
    { fixture, residents },
  )
  console.log(checks)
  for (const r of checks) {
    assert.equal(r.updated, true)
    assert.deepEqual(r.transfers, r.scale === 4 ? [] : [139])
    assert.equal(r.owner, r.scale === 4 ? undefined : 'b')
  }
})
