// Keep the walk fixed while changing material and shape. Then give a
// second resident a chance to disturb a load on the same support.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/carry.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
import { Rounds } from '../src/day/rounds.ts'
import { LocalLog } from '../src/day/capture.ts'
import { entries } from '../src/day/journal.ts'

const out = process.argv[2]
const round = { shape: 'cylinder', width: 0.062, depth: 0.062 }
const runs = []
for (const [name, data] of Object.entries({
  dry: {},
  smooth: { friction: 0.3 },
  slip: { friction: 0.18 },
  short: { ...round, height: 0.08 },
  tall: { ...round, height: 0.2 },
  tap: { width: 0.075, depth: 0.075, height: 0.1, friction: 0.42 },
  toss: { width: 0.075, depth: 0.075, height: 0.1, friction: 0.42 },
  roll: { shape: 'cylinder', width: 0.075, depth: 0.075, height: 0.1, friction: 0.42 },
})) {
  const room = structuredClone(setting)
  Object.assign(room.room.items[1], data)
  const toss = name === 'toss' || name === 'roll'
  if (toss) {
    room.stations[1].x = 0.255
    room.room.items.push({
      id: 'incoming',
      label: 'sample',
      width: 0.047,
      depth: 0.047,
      height: 0.047,
      grip: 0.032,
      color: 0x9f7944,
      kg: 0.115,
      location: { owner: 'b', hand: 'right' },
    })
  }
  const run = new Rounds(residents, 109, room),
    w = run.world,
    s = w.state,
    log = new LocalLog(run)
  const states = []
  const record = (command, id = 'a') => {
    if (!w.enqueue(id, command)) throw Error('invalid instruction')
    log.input()
  }
  const until = (tick) => {
    while (s.tick < tick) {
      w.step()
      if (s.tick % 3 === 0) states.push(structuredClone(s.items))
      log.capture(false)
    }
  }
  record({ action: 'reach', hand: 'right', at: { x: 0.087, y: 1.05, z: 0.156 } })
  if (toss) {
    until(183)
    record({ action: 'release', side: 'right', power: 1 }, 'b')
    until(396)
    assert.ok('loadOffset' in s.items[2].location)
    assert.ok('at' in s.items[1].location && s.items[1].location.at.y < 0.001)
    assert.deepEqual(
      w.events
        .filter((e) => e.tick > 183 && e.kind === 'transfer')
        .map((e) => [e.actor, e.item, e.release ?? 'settled']),
      [
        ['b', 'incoming', 'toss'],
        ['a', 'sample', 'slip'],
        ['a', 'incoming', 'settled'],
      ],
    )
  } else if (name === 'tap') {
    until(183)
    record({ action: 'offer', hand: 'right', at: { x: 0.1, y: 1.21, z: 0.06 }, holdTicks: 200 })
    until(297)
    record(
      {
        action: 'strike',
        limb: 'hand',
        side: 'right',
        power: 0.22,
        toward: { x: 0.013, y: 1.27, z: -0.0475 },
      },
      'b',
    )
    until(525)
  } else {
    until(180)
    record({ action: 'walk', to: room.places.Back, facing: Math.PI, pitch: 0.87 })
    until(500)
    record({ action: 'place', hand: 'right', at: { x: -2, y: 1.015, z: -1.405 } })
    until(690)
  }
  const tape = log.export(residents, room)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'fail'),
    [],
  )
  const slips = entries(tape)
    .filter((e) => e.words.includes('slipped'))
    .map((e) => e.tick)
  assert.deepEqual(
    slips,
    w.events.filter((e) => e.kind === 'transfer' && e.release === 'slip').map((e) => e.tick),
  )
  assert.equal(
    slips.length,
    ['smooth', 'slip', 'tall', 'tap', 'toss', 'roll'].includes(name) ? 1 : 0,
  )
  if (out) {
    const dir = join(out, name)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'day.json'), JSON.stringify(tape))
  }
  runs.push({ name, tape, states, slips })
}

await visualWorker(async (page) => {
  const report = await page.evaluate(async (runs) => {
    const { Replay } = await import('/src/day/tape.ts')
    const { Viewer } = await import('/src/viewer.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { itemPose } = await import('/src/world/surfaces.ts')
    const { scene } = await loadModel('/models/consort-day.glb')
    const eyes = new Eyes(scene)
    const viewer = new Viewer(document.body.appendChild(document.createElement('canvas')), scene)
    return runs.map(({ name, tape, states, slips }) => {
      const replay = new Replay(tape)
      eyes.arrange(replay.at(0))
      viewer.arrange(replay.at(0))
      let deviation = 0,
        free = 0,
        poses = 0,
        maxError = 0
      for (let n = 0; n < states.length; n++) {
        const tick = (n + 1) * 3,
          s = replay.at(tick),
          expected = states[n]
        for (const [i, item] of s.items.entries()) {
          const a = item.location,
            b = expected[i].location
          if ('at' in a !== 'at' in b) throw Error('support ' + tick)
          if ('at' in a) maxError = Math.max(maxError, v(a.at.x, a.at.y, a.at.z).distanceTo(b.at))
        }
        for (const stage of [eyes.stage, viewer.stage]) {
          stage.pose(s)
          for (const [i, item] of s.items.entries()) {
            const surface = itemPose(s, item)
            if (!surface) throw Error('missing base ' + tick)
            const mid = stage.loads[i].localToWorld(v(0, item.height / 2, 0))
            const delta = mid.distanceTo(surface.at)
            if ('at' in item.location) free = Math.max(free, delta)
            else deviation = Math.max(deviation, delta)
            poses++
          }
        }
      }
      for (const t of slips) {
        if (
          !('at' in replay.at(t).items[1].location) ||
          !('owner' in replay.at(t - 1).items[1].location)
        )
          throw Error('missed release')
      }
      return { name, poses, slip: slips[0], deviation, free, maxError }
    })
  }, runs)
  console.table(report)
  for (const { deviation, free, maxError } of report) {
    assert.ok(maxError < 0.00001)
    assert.ok(free < 0.00001)
    assert.ok(deviation < 0.00001)
  }
})
