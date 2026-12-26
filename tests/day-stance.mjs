import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

await visualWorker(async (page) => {
  const { cases, privateCheck, stale } = await page.evaluate(async () => {
    const { World } = await import('/src/world/world.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { motor } = await import('/src/perception/actions.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { stone, paper } = await import('/src/content/reach.ts')
    const { distance } = await import('/src/core/plan.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const cases = []
    function pair(width, depth, offset, detailed, second, gap = 0.48, screen = false) {
      const x = offset,
        z = 2.5
      const height = second ? 1.095 : 1.01
      const item = second ? stone : paper
      const setup = {
        floor: { left: -5, right: 5, near: 4, far: -4 },
        responsive: true,
        planted: true,
        balanced: true,
        people: [{ id: 'me', x, z, yaw: Math.atan2(-x, -z), gaze: { pitch: 0.21, yaw: 0 } }],
        tables: [{ x: 0, z: 0, y: 0, width, depth, height }],
        cases: [],
        panels: [{ x: 0, z: 1.17, y: 0, height: 3, width: 8, depth: 0.05, open: !screen, loss: 8 }],
        items: [{ ...item, location: { at: { x: 0, y: height, z: 0 } } }],
      }
      const a = new World(setup),
        p = a.body('me')
      eyes.arrange(a.state)
      const image = (detailed ? eyes.detailed : eyes.read)(a.state, p, 1)
      // Only the harness knows which pixel is on the selected surface.
      const pt = v(0, height + item.height, 0).project(eyes.camera)
      const uv = screen ? [0.5, 0.5] : [(1 + pt.x) / 2, (1 - pt.y) / 2]
      const ray = eyes.sampleAt
      const action = { action: 'approach', frame: 1, uv, shortOf: gap }
      const issue = (w, enabled) => {
        eyes.projections.visibleClearance = enabled
        const hit = eyes.projections.at('me', 1, uv)
        const controller = motor(w, eyes.projections, 'me', new Set([1]))
        if (!controller.coordinate(action)) throw Error('missing target')
        const cmd = w.body('me').queue[0]
        const plan = controller.plan(action)
        const nominal = gap / distance(p, hit)
        const shift = distance(cmd.to, {
          x: hit.x + (p.x - hit.x) * nominal,
          z: hit.z + (p.z - hit.z) * nominal,
        })
        const focus = distance(cmd.to, hit)
        if (Math.abs(focus - plan.gap) > 1e-6) throw Error('inconsistent approach')
        if (controller.coordinate({ ...action, frame: 2 })) throw Error('borrowed aim')
        w.advance(360)
        const q = w.body('me')
        const stopped = distance(q, hit)
        const angle = Math.cos(Math.atan2(hit.x - q.x, hit.z - q.z) - q.yaw)
        const reached = !w.events.some((e) => e.kind === 'fail')
        const pick = { action: 'reach', hand: 'right', frame: 1, uv }
        const seq = new World(setup)
        if (!seq.sequence('me', [plan, controller.plan(pick)])) throw Error('bad sequence')
        seq.advance(515)
        const lifted = 'owner' in seq.state.items[0].location
        if (distance(q, seq.body('me')) > 1e-6) throw Error('different stopping point')
        const result = {
          hit,
          reached,
          stopped,
          focus,
          angle,
          shift,
          lifted,
          why: seq.events.find((e) => e.kind === 'fail')?.why,
        }
        if (screen) return result
        // Distinguish a ray landing on another visible face of the
        // selected box from an actual gap between the ray and the box.
        result.error = Math.hypot(
          Math.max(Math.abs(hit.x) - item.width / 2, 0),
          Math.max(Math.abs(hit.z) - item.depth / 2, 0),
          Math.max(hit.y - height - item.height, height - hit.y, 0),
        )
        if (enabled) {
          const reach = new World({ ...setup, leanReach: true })
          if (!reach.sequence('me', [plan, controller.plan(pick)])) throw Error('bad reach')
          reach.advance(515)
          result.lean = 'owner' in reach.state.items[0].location
        }
        if (reached && enabled) {
          eyes.arrange(w.state)
          eyes.projections.visibleClearance = true
          ;(detailed ? eyes.detailed : eyes.read)(w.state, q, 2)
          const aim = v(0, height + item.height, 0).project(eyes.camera)
          const arrival = w.save()
          arrival.state.leanReach = true
          const leaned = new World(arrival)
          const secondPick = { ...pick, frame: 2, uv: [(1 + aim.x) / 2, (1 - aim.y) / 2] }
          if (!motor(leaned, eyes.projections, 'me', new Set([2])).coordinate(secondPick))
            throw Error('bad aim')
          leaned.advance(155)
          result.closeLean = 'owner' in leaned.state.items[0].location
          const close = motor(w, eyes.projections, 'me', new Set([2]))
          if (!close.coordinate(secondPick)) throw Error('missed second view')
          w.advance(155)
          result.nearWhy = w.events.find((e) => e.kind === 'fail')?.why
          result.nearAim = eyes.projections.at('me', 2, [(1 + aim.x) / 2, (1 - aim.y) / 2])
          result.near = 'owner' in w.state.items[0].location
        }
        return result
      }
      const old = issue(new World(setup), false)
      const fresh = issue(new World(setup), true)
      if (screen) return JSON.stringify([image, old, fresh])
      cases.push({ width, depth, offset, detailed, second, gap, old, fresh, ray })
    }
    for (const detailed of [false, true])
      for (const second of [false, true]) {
        for (const [width, depth] of [
          [0.48, 0.24],
          [0.58, 0.36],
          [1.16, 0.42],
          [0.79, 0.54],
        ])
          for (const offset of [-2.1, -1, 0, 0.5, 1.4, 2.5])
            pair(width, depth, offset, detailed, second)
        pair(0.45, 0.32, 0.3, detailed, second, 0.85)
      }
    const privateCheck =
      pair(0.55, 0.42, 0.32, false, true, 0.48, true) ===
      pair(0.82, 0.52, 0.32, false, false, 0.48, true)
    // Preserve an earlier aiming lease. The actor cannot see a new
    // obstruction through an old picture, even as the world keeps moving.
    const s = {
      floor: { left: -4, right: 4, near: 4, far: -4 },
      responsive: true,
      people: [{ id: 'a', x: 0, z: 2.6, yaw: Math.PI, gaze: { pitch: 0.2, yaw: 0 } }],
      panels: [{ x: 0, z: 0.87, width: 4, depth: 0.06, y: 0, height: 3, open: true, loss: 3 }],
      tables: [{ x: 0, y: 0, z: 0, width: 1.16, depth: 0.48, height: 1.04 }],
      cases: [],
      items: [],
    }
    const w = new World(s),
      p = w.body('a')
    eyes.arrange(w.state)
    eyes.projections.visibleClearance = true
    eyes.read(w.state, p, 11)
    const pt = v(0, 1.04, 0).project(eyes.camera)
    const request = {
      action: 'approach',
      frame: 11,
      uv: [(1 + pt.x) / 2, (1 - pt.y) / 2],
      shortOf: 0.48,
    }
    const a = motor(w, eyes.projections, 'a', new Set([11]))
    const saved = a.plan(request)
    const release = eyes.projections.retain('a', [11])
    w.state.panels[0].open = false
    w.advance(194)
    eyes.read(w.state, p, 12)
    const same = JSON.stringify(a.plan(request)) === JSON.stringify(saved)
    a.coordinate(request)
    release()
    const expired = !a.coordinate(request)
    w.advance(280)
    return {
      cases,
      privateCheck,
      stale: {
        same,
        expired,
        requested: saved.gap,
        stopped: p.z,
        fail: w.events.filter((e) => e.kind === 'fail').map((e) => e.why),
      },
    }
  })
  const tally = (v) => ({
    medianMm: 1000 * cases.map((r) => r[v].error).sort((a, b) => a - b)[50],
    arrived: cases.filter((r) => r[v].reached).length,
    took: cases.filter((r) => r[v].lifted).length,
  })
  const old = tally('old'),
    fresh = tally('fresh')
  await mkdir('test-results/day', { recursive: true })
  await writeFile('test-results/day/stance.json', JSON.stringify(cases))
  console.log({
    trials: cases.length,
    old,
    fresh,
    secondView: cases.filter((c) => c.fresh.near).length,
    lean: cases.filter((c) => c.fresh.lean).length,
    closeLean: cases.filter((c) => c.fresh.closeLean).length,
    privateCheck,
    stale,
  })
  assert.ok(privateCheck && stale.same && stale.expired)
  assert.ok(stale.requested > 0.48 && stale.stopped > 1.17)
  assert.deepEqual(stale.fail, ['blocked path'])
  assert.ok(
    cases.filter((c) => c.fresh.lean).length >= 90 &&
      cases.filter((c) => c.fresh.closeLean).length >= 90,
  )
  assert.ok(fresh.arrived >= 93 && fresh.took >= 75 && fresh.medianMm < 0.5)
  assert.ok(fresh.arrived > old.arrived && fresh.took > old.took)
  for (const { gap, fresh, old } of cases) {
    assert.ok(fresh.focus >= gap - 1e-5 && fresh.focus <= gap + 0.24001)
    assert.ok(fresh.shift <= 0.31001)
    if (gap === 0.85) {
      assert.ok(fresh.shift < 1e-5 && !fresh.near && !fresh.lean && !fresh.closeLean)
      assert.equal(fresh.why, 'out of reach')
    }
    if (old.reached) assert.equal(fresh.reached, true)
    if (fresh.reached)
      assert.ok(Math.abs(fresh.stopped - fresh.focus) < 1e-6 && fresh.angle > 0.999)
  }
})
