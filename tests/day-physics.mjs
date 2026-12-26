// Exercise the same on-screen controller as the spectator. No agent
// receives reference coordinates, target identities or planned landings.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { visualWorker } from '../scripts/visual-worker.mjs'
import roles from '../src/day/qing.json' with { type: 'json' }
import { Replay, readTape } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'

await visualWorker(async (page) => {
  const result = await page.evaluate(async (roles) => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel, v } = await import('/src/motion/rig.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { moving } = await import('/src/world/rigid.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const run = new Rounds(roles)
    run.observe(eyes)
    const practice = new Practice(run)
    practice.guide(1)
    const { world } = run
    const s = world.state,
      p = s.people[1],
      piece = s.items[0]
    const snapshots = [],
      views = [],
      heard = []
    const step = () => {
      practice.step()
      snapshots[s.tick] = JSON.stringify(s)
      for (const q of s.people)
        if (q.glance?.sound && q.glance.start === s.tick) heard.push([q.id, s.tick])
    }
    const wait = (n) => {
      for (let i = 0; i < n; i++) step()
    }
    const finish = () => {
      const started = s.tick
      while (p.active || p.queue.length || p.recovery || moving(s)) {
        step()
        if (s.tick - started > 900) throw Error('Did not settle ' + practice.status)
      }
      wait(20)
    }
    const use = (cmd) => {
      if (!practice.use(cmd)) throw Error('Not accepted ' + cmd.action)
      snapshots[s.tick] = JSON.stringify(s)
      finish()
    }
    const aim = (cmd) => {
      eyes.present(s, p, 3)
      const q = piece.location.at
      const point = v(q.x, q.y + piece.height, q.z).project(eyes.camera)
      const uv = [0.5 + 0.5 * point.x, 0.5 - 0.5 * point.y]
      if (!uv.every((x) => x > 0.01 && x < 0.99))
        throw Error(
          'Not visible ' + JSON.stringify({ uv, q, x: p.x, z: p.z, yaw: p.yaw, gaze: p.gaze }),
        )
      if (!practice.point(eyes, uv, cmd)) throw Error('Not accepted ' + cmd.action)
      views.push({ tick: s.tick, uv, at: q, aim: p.queue[0].toward ?? p.queue[0].at })
      snapshots[s.tick] = JSON.stringify(s)
      finish()
    }
    wait(24)
    aim({ action: 'reach', hand: 'right' })
    use({ action: 'turn', by: Math.PI })
    use({ action: 'step', left: 0, forward: 0.435 })
    use({ action: 'look', yaw: 0, pitch: 0.63 })
    use({ action: 'release', side: 'right', power: 0 })
    use({ action: 'look', yaw: -0.68, pitch: 1.34 })
    aim({ action: 'strike', limb: 'foot', side: 'right', power: 1 })
    wait(95)
    const tape = practice.log.export(roles)
    const replay = new Replay(tape)
    for (let k = 1; k <= s.tick; k++) {
      if (JSON.stringify(replay.at(k)) !== snapshots[k]) throw Error('Seek failed ' + k)
    }
    return {
      tape,
      views,
      heard,
      events: world.events.filter((e) => ['fail', 'transfer', 'impact'].includes(e.kind)),
    }
  }, roles)
  const { tape, views, heard, events } = result
  console.log(
    { end: tape.frames.at(-1).tick, heard },
    JSON.stringify(views),
    JSON.stringify(events),
  )
  const log = entries(tape).filter((e) => e.kind === 'contact')
  console.log(log, tape.frames.at(-1).items[0].location)
  assert.equal(readTape(tape).usage.attempts, 0)
  assert(heard.some(([person]) => person !== 'resident-1'))
  assert.deepEqual(
    log.map((e) => e.words.split(' · ')[0]),
    ['Picked up', 'Let go of', 'Struck'],
  )
  assert(views.every(({ at, aim }) => Math.hypot(at.x - aim.x, at.z - aim.z) < 0.04))
  const replay = new Replay(tape)
  for (const { tick } of log.toReversed()) {
    const before = structuredClone(replay.at(tick - 1).items[0])
    const after = replay.at(tick).items[0]
    assert.notDeepEqual(after, before)
  }
  if (process.argv[2]) {
    await mkdir(process.argv[2], { recursive: true })
    await writeFile(join(process.argv[2], 'day.json'), JSON.stringify(tape))
  }
})
