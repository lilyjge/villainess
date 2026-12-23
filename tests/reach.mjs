import assert from 'node:assert/strict'
import { saveView } from './worker.mjs'

export async function reachChecks(page) {
  const result = await page.evaluate(async () => {
    const { desktop, paper, stone } = await import('/src/content/reach.ts')
    const { controls } = await import('/src/perception/actions.ts')
    const { contactTick } = await import('/src/world/types.ts')
    const rows = []
    for (const item of [paper, stone]) {
      const setup = desktop(item)
      const r = start(setup),
        p = r.world.body('reader')
      r.capture()
      eyes.stage.eyes(eyes.camera, p)
      const actor = controls(r, eyes.projections, p.id)
      const image = actor.input().images[0]
      const expected = { x: 0, y: setup.tables[0].height + item.height, z: 0 }
      // Project independent known points in the test only. The actor receives
      // their UVs, never a named target or the renderer’s depth map.
      const uv = ({ x, y, z }) => {
        const ndc = eyes.camera.position.clone().set(x, y, z).project(eyes.camera)
        return [0.5 + ndc.x / 2, 0.5 - ndc.y / 2]
      }
      const points = [expected, { x: -0.18, y: 1.035, z: 0.133 }, { x: -1.02, y: 0, z: -0.67 }]
      const samples = points.map((at) => {
        const q = uv(at),
          hit = eyes.projections.at(p.id, image.frame, q)
        return { q, hit, error: hit ? Math.hypot(at.x - hit.x, at.y - hit.y, at.z - hit.z) : null }
      })
      const hit = (uv) => eyes.projections.at(p.id, image.frame, uv)
      const behind = eyes.camera.position.clone()
      const edge = points[1]
      behind.lerp(behind.clone().set(edge.x, edge.y, edge.z), 2)
      const denied = {
        cuff: hit([0.6, 0.94]),
        neighbour: hit([0.5, 0.02]),
        throughEdge: hit(uv(behind)),
      }
      const empty = uv({ x: -0.155, y: setup.tables[0].height, z: 0.04 })
      const attempts = {}
      for (const mode of [
        'aim',
        'edge',
        'floor',
        'moved',
        'blind',
        'camera',
        'place',
        'unsupported',
      ]) {
        const r = start(setup, { interval: 20 })
        const client = controls(r, eyes.projections, p.id)
        const w = r.world
        r.capture()
        if (mode === 'moved') {
          w.enqueue('neighbour', { action: 'reach', hand: 'right', at: expected })
          r.advance(18)
        }
        if (mode === 'camera') {
          client.attempt({ action: 'look', gaze: { yaw: 0.41, pitch: 0.38 } })
          client.inspect()
          r.advance(20)
        }
        const q = samples[mode === 'edge' ? 1 : mode === 'floor' ? 2 : 0].q
        const aim = { action: 'reach', hand: 'right', frame: 1, uv: q }
        if (client.attempt({ ...aim, frame: 999 }) || client.attempt({ ...aim, uv: [-0.1, 0.5] }))
          throw Error('invalid image point admitted')
        if (client.attempt({ action: 'reach', at: expected, hand: 'right' }))
          throw Error('world coordinates accepted')
        const commands = [
          mode === 'blind'
            ? { action: 'reach', hand: 'right', offset: [-0.123, expected.y, 0.475] }
            : aim,
        ]
        if (mode === 'place') commands.push({ ...aim, action: 'place', uv: empty })
        if (mode === 'unsupported') commands.push({ action: 'embroider' })
        const ok = client.attempt(...commands)
        r.advance(commands.length > 1 ? 220 : contactTick)
        if (
          mode === 'unsupported' &&
          (!w.events.some((e) => e.kind === 'gap' && e.capability === 'embroider') ||
            JSON.stringify(client.input()).includes('embroider'))
        )
          throw Error('implementation gap was lost or made public')
        const original = w.events.find((e) => e.actor === p.id && e.command?.action === 'reach')
        attempts[mode] = {
          ok,
          where: w.state.items[0].location,
          at: original?.command.at,
          why: w.events.find((e) => e.actor === p.id && e.kind === 'fail')?.why,
          touches: r.signals.filter((s) => s.seat === 0 && s.observed.sense === 'touch').length,
        }
      }
      rows.push({ name: item.label, png: image.png, samples, denied, attempts })
    }
    return rows
  })
  for (const [index, row] of result.entries()) {
    await saveView('aim-' + index, row.png)
    delete row.png
    console.log(
      row.name,
      'max error (mm)',
      Math.max(...row.samples.map((s) => s.error)) * 1000,
      row.denied,
    )
    assert(row.denied.cuff.y > 1.1 && row.denied.cuff.z > 0.133)
    assert(row.denied.neighbour.y > 1.1 && row.denied.neighbour.z < -0.05)
    assert(Math.abs(row.denied.throughEdge.z - 0.133) < 0.002)
    assert.equal(row.attempts.place.where.at?.y, 1.06, JSON.stringify(row.attempts.place))
    assert(Math.abs(row.attempts.place.where.at.x + 0.155) < 0.003)
    assert.equal(row.attempts.unsupported.where.owner, 'reader')
    for (const sample of row.samples)
      assert(
        sample.error !== null && sample.error < 0.012,
        'visible depth error ' + JSON.stringify(sample),
      )
    const { aim, edge, floor, moved, blind, camera } = row.attempts
    for (const success of [aim, blind, camera]) {
      assert(success.ok)
      assert.equal(success.where.owner, 'reader', JSON.stringify(success))
    }
    assert.deepEqual(aim.at, camera.at)
    assert.deepEqual(aim.at, moved.at)
    assert.equal(edge.why, 'miss')
    assert.equal(edge.touches, 1)
    assert.equal(floor.why, 'out of reach')
    assert.equal(floor.touches, 0)
    assert.equal(moved.where.owner, 'neighbour')
    assert.equal(moved.why, 'miss')
    console.log('Depth, edge, floor, blind reach and both moving trials passed.')
  }
  return result
}
