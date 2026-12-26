import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  const rows = await page.evaluate(async () => {
    const { study } = await import('/src/embodiment/study.ts')
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const result = []
    for (const scene of [
      { task: 'stroll' },
      { task: 'delivery', interrupt: 'before-grasp', destination: 'clear' },
      { task: 'gates', side: 'left', screen: false, motion: 'standing' },
    ]) {
      const trace = (t, custom) => {
        const first = t.current()
        const { serial } = first.dispatch
        t.advance(serial, 26)
        const refresh = t.refresh(serial)
        const action =
          scene.task === 'delivery'
            ? {
                action: 'reach',
                hand: 'right',
                frame: refresh.packet.targets[0].frame,
                uv: [0.337, 0.54],
              }
            : null
        const next = t.finishTurn(
          serial,
          { action, speech: null, reconsiderAfterSeconds: 1 },
          false,
        )
        const end = t.finishTurn(next.dispatch.serial, null, true)
        const { archive, counts } = custom
          ? t.finish()
          : { archive: t.archive(), counts: t.counts() }
        return JSON.stringify([first, refresh, next, end, counts, archive])
      }
      const baseline = trace(
        openContinuous(eyes, scene, { policy: 'deliberate', images: 128 }),
        false,
      )
      const control = trace(study(eyes, { scene, level: 'basic' }), true)
      if (baseline !== control) throw Error('Baseline mismatch: ' + scene.task)
    }
    for (const scene of [
      { task: 'screen', closed: false },
      { task: 'screen', closed: true },
      { task: 'screen', closed: false, alternate: true },
      { task: 'screen', closed: true, alternate: true },
    ]) {
      let first
      let firstGrid
      for (const side of [-1, 1]) {
        const t = study(eyes, { scene: { ...scene, side }, level: 'space' })
        const initial = t.current()
        const frame = initial.dispatch.packet.targets[0].frame
        t.advance(1, 430)
        const moved = t.refresh(1)
        const sample = JSON.stringify([initial, moved])
        const grid = moved.samples
          .find((s) => s.visibleSpace?.tick === 440)
          .visibleSpace.surfaces.flat()
        const reply = t.finishTurn(
          1,
          {
            action: { action: 'reach', hand: 'right', frame, uv: [0.5, 0.5] },
            speech: null,
            reconsiderAfterSeconds: null,
          },
          true,
        )
        const { archive } = t.finish()
        const end = archive.moments.at(-1).state
        result.push({
          closed: scene.closed,
          weight: !!scene.alternate,
          side,
          equal: first === undefined ? null : first === sample,
          changedCells: firstGrid
            ? grid.filter((v, i) => JSON.stringify(v) !== JSON.stringify(firstGrid[i])).length
            : null,
          motion: reply.result.motion,
          open: end.panels[0].open,
          at: end.items[0].location.at,
          fail: archive.effects.filter((e) => e.kind === 'fail'),
        })
        first = sample
        firstGrid = grid
      }
    }
    return result
  })
  console.table(rows)
  for (const r of rows) {
    assert.equal(r.motion, 'rejected')
    assert.equal(r.open, !r.closed)
    assert.equal(r.at?.x, r.side * 0.155)
    assert.deepEqual(r.fail, [])
    if (r.equal !== null) {
      assert.equal(r.equal, r.closed)
      if (r.closed) assert.equal(r.changedCells, 0)
      if (!r.closed && r.weight) assert(r.changedCells > 0)
    }
  }
})
