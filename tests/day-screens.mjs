import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { cases, photos } = await page.evaluate(async () => {
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { doorPlaces, cast } = await import('/src/day/room.ts')
    const { entries } = await import('/src/day/journal.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const photos = {},
      cases = []
    const study = {
      title: 'Study',
      room: {
        joinery: true,
        floor: { left: -4, right: 4, near: 4, far: -4 },
        panels: [],
        items: [],
        cases: [],
        tables: [],
      },
      stations: [{ x: 1, z: 2, yaw: 0, id: 'a' }],
      places: {},
      doorways: [
        {
          name: 'Test',
          x: 0,
          z: 0,
          span: 6,
          opening: 1.6,
          height: 2.54,
          loss: 30,
          facing: 'south',
          closed: true,
        },
      ],
    }
    for (const startAt of [
      ...Object.keys(doorPlaces),
      'Test · right screen',
      'Test · left screen',
    ]) {
      const layout = startAt.startsWith('Test') ? study : undefined
      const axis = layout ? 'x' : 'z'
      const side = startAt.includes('right') ? -1 : 1
      const hand = side === 1 ? 'left' : 'right'
      const residents = [{ ...cast[0], startAt }]
      const r = new Rounds(residents, 109, layout)
      const player = new Practice(r)
      player.guide(0)
      const w = r.world,
        s = w.state,
        p = s.people[0],
        screen = s.panels.find(
          (b) =>
            b.rail?.pull &&
            Math.abs(b[axis] - p[axis]) < 1 &&
            Math.sign(b.rail.opened - b.rail.closed) === (layout ? -side : side),
        )
      eyes.arrange(s)
      let previous = 0
      for (const action of layout ? ['open', 'close'] : ['close', 'open']) {
        const id = startAt.split(' ')[0] + '-' + hand + '-' + action
        const result = { id }
        const frame = eyes.read(s, p, s.tick + 1)
        photos[id] = frame.png
        const pull = layout
          ? v(
              screen.x + side * (screen.width / 2 - screen.rail.pull),
              screen.y + 1.21,
              screen.z + screen.depth / 2,
            )
          : v(
              screen.x + screen.width / 2,
              screen.y + 1.21,
              screen.z - side * (screen.depth / 2 - screen.rail.pull),
            )
        const projected = pull.clone().project(eyes.camera)
        const uv = [0.5 + projected.x / 2, 0.5 - projected.y / 2]
        result.uv = uv.map((x) => +x.toFixed(4))
        const hit = eyes.projections.at(p.id, s.tick + 1, uv)
        result.aim = hit ? pull.distanceTo(hit) : null
        eyes.present(s, p, 2)
        result.accepted = player.point(eyes, uv, { action, hand })
        let max = 0,
          count = 0
        for (let i = 0; i < 185; i++) {
          const events = w.events.length
          player.step()
          if (!w.events.slice(events).some((e) => e.kind === 'panel')) continue
          const patch = p.active?.contactAt
          if (!patch) continue
          if (i === 102 || i === 128) photos[id + '-' + i] = eyes.read(s, p, s.tick + 1).png
          eyes.stage.pose(s)
          const grip = eyes.stage.rigs.get(p.id).world(hand === 'right' ? 'Grip_R' : 'Grip_L', v())
          max = Math.max(max, grip.distanceTo(v(patch.x, patch.y, patch.z)))
          count++
        }
        result.hold = [count, +max.toFixed(6)]
        const trace = w.events.slice(previous)
        result.fail = trace.filter((e) => e.kind === 'fail').map((e) => e.why)
        result.end = trace.filter((e) => e.kind === 'door').map((e) => e.open)
        previous = w.events.length
        result.status = player.status
        cases.push(result)
      }
      const tape = player.log.export(residents, layout),
        replay = new Replay(tape)
      const contacts = entries(tape).filter((e) => e.kind === 'contact')
      const stops = w.events.filter((e) => e.kind === 'door')
      if (
        contacts.length !== 2 ||
        contacts.some(
          (e, i) =>
            e.tick !== stops[i].tick ||
            e.words !== (stops[i].open ? 'Opened screen' : 'Closed screen'),
        )
      )
        throw Error('door journal ' + JSON.stringify(cases.slice(-2)))
      const index = s.panels.indexOf(screen)
      for (const e of [stops[1], stops[0], stops[1]]) {
        const at = e.open ? screen.rail.opened : screen.rail.closed
        if (
          replay.at(e.tick - 1).panels[index][axis] === at ||
          replay.at(e.tick).panels[index][axis] !== at
        )
          throw Error('door seek')
      }
    }
    return { cases, photos }
  })
  for (const [name, data] of Object.entries(photos))
    await writeFile(dir + '/door-' + name + '.png', Buffer.from(data.split(',')[1], 'base64'))
  console.log(JSON.stringify(cases))
  for (const r of cases) {
    assert.ok(r.accepted && r.aim !== null && r.aim < 0.01, r.id)
    assert.deepEqual(r.fail, [], r.id)
    assert.ok(r.status.startsWith(r.id.endsWith('open') ? 'opened' : 'closed'), r.id)
    assert.deepEqual(r.end, [r.id.endsWith('open')], r.id)
    assert.ok(r.hold[0] === 60 && r.hold[1] < 0.003, r.id)
  }
})
