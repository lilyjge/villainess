// The near resident sees a turn from the front, another passer at the
// gate and a change of light. Only post-run analysis knows who moved.
import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import qing from '../src/day/qing.json' with { type: 'json' }
await visualWorker(async (page) => {
  for (const sideRoom of [false, true]) await follow(page, sideRoom)
})

async function follow(page, sideRoom) {
  // Keep the straight walk for comparison and follow the current
  // messenger independently through her turn toward reception.
  // Isolate pursuit by the observer from optional pursuit by bystanders.
  const people = qing.map(({ stays, joinWalks, ...role }) => (sideRoom ? { ...role, stays } : role))
  const rows = await page.evaluate(async (qing) => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Pursuit } = await import('/src/perception/pursuit.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const eyes = new Eyes(model)
    const rows = []
    for (const t of [0, 7, 22, 41]) {
      const run = new Rounds(qing, 109),
        control = new Practice(run)
      const w = run.world,
        s = w.state,
        p = s.people[0],
        q = s.people[3]
      control.guide(0)
      eyes.arrange(s)
      for (let i = 0; i < t; i++) control.step()
      const probes = []
      const startRange = Math.hypot(p.x - q.x, p.z - q.z)
      for (let n = 0; n <= 320; n += 10) {
        const initial = n === 0
        if (!initial) for (let j = 0; j < 10; j++) control.step()
        if (initial) {
          eyes.present(s, p, 3)
          for (const y of [0.72, 0.98, 1.23, 1.42, 1.56]) {
            const center = v(q.x, y, q.z).project(eyes.camera)
            const uv = [0.5 + center.x / 2, 0.5 - center.y / 2]
            for (const move of [true, false]) {
              probes.push({ move, y, uv, error: 0, vertical: 0, tracker: new Pursuit() })
            }
          }
        }
        const e = new Pursuit()
        eyes.follow(s, p, e, initial)
        for (const a of probes) {
          if (a.lost !== undefined) continue
          const trace = e.trace.at(-1)
          a.tracker.see(trace, false)
          const aim = initial ? a.tracker.follow(t, a.uv, t, a.move) : a.tracker.advance()
          if (!aim) a.lost = n
          else {
            const d = Math.hypot(aim.target.x - q.x, aim.target.z - q.z)
            a.error = Math.max(a.error, d)
            a.vertical = Math.max(a.vertical, Math.abs(aim.target.y - a.y))
            if (d > 0.5) a.stray = n
          }
        }
        if (initial) control.point(eyes, probes[4].uv, { action: 'follow', gap: 1.2 })
      }
      for (const { tracker, uv, ...a } of probes)
        rows.push({
          t,
          ...a,
          error: +a.error.toFixed(2),
          vertical: +a.vertical.toFixed(2),
          advance: +(0.05 - p.z).toFixed(2),
          across: +(-0.65 - p.x).toFixed(2),
          closing: +(startRange - Math.hypot(p.x - q.x, p.z - q.z)).toFixed(2),
        })
    }
    return rows
  }, people)
  console.table(rows)
  for (const move of [true, false]) {
    const live = rows.filter((r) => r.move === move)
    console.log(
      move,
      live.filter((r) => r.lost === undefined && !r.stray).length,
      'of',
      live.length,
    )
    assert.equal(live.length, 20)
    if (move && sideRoom) {
      assert.ok(live.every((r) => !r.stray && r.advance > 1 && r.closing > 0))
      assert.ok(
        live.filter((r) => r.y === 1.23 && r.lost === undefined && r.across > 0.5).length >= 3,
      )
    } else if (move) {
      assert.ok(live.every((r) => !r.stray && r.advance > 4.2))
      assert.ok(live.filter((r) => r.lost === undefined).length >= 16)
      assert.ok(
        live.filter((r) => r.y === 1.23).every((r) => r.vertical < 0.4 && r.lost === undefined),
      )
    }
  }
}
