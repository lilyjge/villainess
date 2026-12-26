import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  const trials = await page.evaluate(async () => {
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { World } = await import('/src/world/world.ts')
    const { storage, gallery, outerCourt } = await import('/src/content/storage.ts')
    const { remember, recognize } = await import('/src/perception/cue.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const results = []
    for (const supply of [gallery.object, outerCourt.object]) {
      const scene = (offset = 0, moved = 0, hidden = false, empty = false) => {
        const { setup } = storage({ ...gallery, object: supply })
        const item = setup.items[0]
        setup.people[0].z += 0.09
        item.location.at.x += offset
        if (hidden) {
          const { x, z } = setup.tables[0]
          setup.panels.push({
            x,
            z: z + 0.23,
            width: 1.3,
            depth: 0.018,
            height: 1.94,
            y: 0,
            loss: 35,
          })
        }
        if (empty) setup.items = []
        const world = new World(setup)
        const s = world.state,
          p = s.people[0]
        for (let t = 0; t < 24 + moved; t++) world.step()
        eyes.arrange(s)
        return {
          s,
          p,
          at: v(item.location.at.x, item.location.at.y + item.height, item.location.at.z),
        }
      }
      for (const resolution of [2, 3, 4]) {
        const { s, p, at } = scene()
        eyes.present(s, p, resolution)
        const u = at.clone().project(eyes.camera)
        const tap = [0.5 + 0.5 * u.x, 0.5 - 0.5 * u.y]
        if (eyes.study(s, s.people[1], true, () => true)) throw Error('Borrowed view')
        let cue, lease
        eyes.study(s, p, true, (field, data) => {
          cue = remember(field, tap)
          lease = data
          return true
        })
        if (!cue || lease.at(p.id, s.tick, tap)) throw Error('Leaked projection')
        const trials = []
        for (const offset of [-0.145, -0.065, 0, 0.065, 0.145, 'gone', 'screen']) {
          const { s, p, at } = scene(
            typeof offset === 'number' ? offset : 0,
            63,
            offset === 'screen',
            offset === 'gone',
          )
          eyes.study(s, p, false, (field, data) => {
            const uv = recognize(field, cue),
              pos = uv && data.at(p.id, field.frame, uv)
            trials.push({ offset, miss: pos ? Math.round(1000 * at.distanceTo(pos)) : null })
            return true
          })
        }
        results.push({ item: supply.id, resolution, trials })
      }
    }
    return results
  })
  for (const t of trials)
    console.log(
      t.item,
      t.resolution,
      t.trials.map((r) => r.miss),
    )
  for (const t of trials) {
    for (const { offset, miss } of t.trials) {
      if (typeof offset === 'string') assert.equal(miss, null)
      else assert.ok(miss !== null && miss <= 20, JSON.stringify({ item: t.item, offset, miss }))
    }
  }
})
