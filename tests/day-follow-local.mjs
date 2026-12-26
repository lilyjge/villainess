import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import fixture from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const rows = await page.evaluate(
    async ({ fixture, residents }) => {
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const rows = []
      for (const [scale, mode] of [
        [2, 'steady'],
        [3, 'look'],
        [4, 'stop'],
        [3, 'switch'],
        [2, 'lost'],
        [2, 'speak'],
      ]) {
        const setting = structuredClone(fixture)
        const { room, stations } = setting
        Object.assign(room, { items: [], tables: [], panels: [] })
        room.floor.far = -21
        Object.assign(stations[0], { x: 13, z: -8.3, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.12 } })
        Object.assign(stations[1], { x: 13, z: -10.8, yaw: Math.PI - 0.32 })
        const r = new Rounds(residents, 109, setting)
        const w = r.world,
          s = w.state,
          [p, q] = s.people
        w.enqueue(
          q.id,
          { action: 'walk', to: { x: 14.35, z: -15.3 } },
          { action: 'wait', ticks: 450 },
        )
        const c = new Practice(r)
        c.guide(0)
        eyes.arrange(s)
        const uv = [0.5, 0.54]
        const follow = () => c.point(eyes, uv, { action: 'follow', gap: 1.15 })
        if (follow()) throw Error('hidden eye was not refused')
        eyes.present(s, q, scale)
        if (follow()) throw Error('wrong seat was not refused')
        eyes.present(s, p, scale)
        c.step()
        if (follow()) throw Error('stale picture was not refused')
        eyes.present(s, p, scale)
        if (!follow()) throw Error('initial target failed ' + scale)
        const all = []
        for (let i = 1; i <= 335; i++) {
          if (i === 73) {
            if (mode === 'look') c.use({ action: 'look', yaw: -0.31, pitch: 0.12 })
            if (mode === 'stop') c.use({ action: 'stop' })
            if (mode === 'switch') c.guide(1)
            if (mode === 'lost') {
              room.panels.push({
                x: 13,
                z: -10.81,
                y: 0,
                width: 7.8,
                height: 3,
                depth: 0.07,
                loss: 65,
              })
              s.panels = structuredClone(room.panels)
              c.log.input()
              eyes.arrange(s)
            }
            if (
              mode === 'speak' &&
              !c.use({ action: 'speak', speech: { text: 'Hello.', volume: 'normal' } })
            )
              throw Error('could not speak')
          }
          all.push(structuredClone(p))
          if (i < 335) c.step()
        }
        const tape = c.log.export(residents, setting)
        const replay = new Replay(JSON.parse(JSON.stringify(tape)))
        for (let i = all.length; i >= 1; i--) {
          if (JSON.stringify(replay.at(i).people[0]) !== JSON.stringify(all[i - 1]))
            throw Error('seek ' + mode + ' ' + i)
        }
        rows.push({
          mode,
          scale,
          z: p.z,
          x: p.x,
          status: c.status,
          active: !!p.active?.command.follow,
          started: all.findIndex((b) => !!b.active?.command.follow) + 1,
          last: all.findLastIndex((b) => !!b.active?.command.follow) + 1,
        })
      }
      return rows
    },
    { fixture, residents },
  )
  console.table(rows)
  for (const row of rows) {
    assert.equal(row.started, 2)
    if (['steady', 'speak'].includes(row.mode)) assert.ok(row.z < -13 && row.active)
    else if (row.mode === 'lost') assert.ok(row.last >= 73 && row.last < 86)
    else assert.ok(row.last >= 72 && row.last <= 74)
  }
})
