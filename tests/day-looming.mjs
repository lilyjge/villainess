// Hold the words, actor and timing fixed. An incoming contour can
// change posture before contact only through the observer's own camera.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { Replay } from '../src/day/tape.ts'
await visualWorker(async (page) => {
  const results = await page.evaluate(async (save) => {
    const { Rounds } = await import('/src/day/rounds.ts')
    const { Practice } = await import('/src/day/practice.ts')
    const { Replay } = await import('/src/day/tape.ts')
    const { openShared } = await import('/src/agent/shared.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { impulse } = await import('/src/world/rigid.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const cast = [{ role: 'Observer', identity: 'I am here.', goal: 'Look around.' }]
    function fixture(blocked) {
      return {
        title: 'Moving surfaces',
        room: {
          responsive: true,
          floor: { left: -4, right: 4, far: -4, near: 4 },
          tables: [],
          items: [],
          cases: [],
          panels: blocked
            ? [{ x: 0, z: 0.51, y: 0, width: 2.6, depth: 0.05, height: 2.5, loss: 41 }]
            : [],
        },
        stations: [{ id: 'here', x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 0 } }],
        places: { Here: { x: 0, z: 0, yaw: 0 } },
      }
    }
    function projectile(x, shape, speed = 5.4) {
      const kg = 0.082
      const item = {
        id: 'inFlight',
        label: 'sample',
        color: 0xa25436,
        width: 0.112,
        depth: 0.112,
        height: 0.112,
        kg,
        grip: 0.04,
        ...(shape === 'box' ? {} : { shape }),
        location: { at: { x, y: 1.52, z: 2.75 } },
      }
      impulse(item, { x: 0, y: (kg * 9.81 * 2.75) / speed / 2, z: -kg * speed })
      return item
    }
    function run(x, blocked, shape = 'box', phase = 0, sight = true) {
      const setting = fixture(blocked)
      const run = new Rounds(cast, 100 + phase, setting)
      const w = run.world,
        s = w.state,
        p = s.people[0]
      s.items.push(projectile(x, shape))
      w.enqueue(p.id, { action: 'wait', ticks: 135 })
      if (sight) run.observe(eyes)
      const practice = new Practice(run)
      const poses = [JSON.stringify(s)]
      let reacted,
        peak = 0
      for (let t = 1; t <= 108; t++) {
        practice.step()
        if (p.brace && !reacted) reacted = { tick: t, side: p.brace.side }
        if (sight) {
          eyes.stage.pose(s)
          eyes.stage.eyes(eyes.camera, p)
          peak = Math.max(peak, Math.abs(eyes.camera.position.x))
        }
        poses.push(JSON.stringify(s))
      }
      const tape = practice.log.export(cast, setting)
      const replay = new Replay(tape)
      for (let j = replay.end; j >= 0; j--)
        if (JSON.stringify(replay.at(j)) !== poses[j]) throw Error('Pose mismatch at ' + j)
      const hits = w.events.filter((e) => e.kind === 'touch').map((e) => [e.tick, e.touch.site])
      return {
        x,
        shape,
        blocked,
        phase,
        sight,
        reacted,
        hits,
        peak,
        settled: !p.brace,
        poses: poses.length,
        tape:
          save && sight && !blocked && shape === 'box' && x === 0.08 && !phase ? tape : undefined,
      }
    }
    // Same pair through the model decision path, including every frame,
    // action target, hearing, personal evidence and opening time.
    function inputs(x, blocked) {
      const run = new Rounds(cast, 100, fixture(blocked))
      const trial = run.trial
      trial.setup.items.push(projectile(x, 'box'))
      const views = []
      const reader = {
        projections: eyes.projections,
        arrange: (s) => eyes.arrange(s),
        read(s, p, n) {
          const view = eyes.read(s, p, n)
          views.push([s.tick, n, view])
          return view
        },
      }
      const session = openShared(reader, trial, {
        turns: [2],
        intervalTicks: 20,
        decisionTicks: 23,
        coordinated: true,
        openingOnly: true,
      })
      const first = session.advance(0).arrivals[0]
      session.finishTurn(first, { action: null, speech: null, reconsiderAfterSeconds: 1 })
      const more = session.advance(20)
      const at = session.snapshot()
      return { views, first, more: more.arrivals, brace: at.people[0].brace, opening: at.tick }
    }
    const compare = (blocked) => {
      const a = inputs(0.08, blocked),
        b = inputs(0.63, blocked)
      return {
        views: a.views.length,
        same: JSON.stringify(a) === JSON.stringify(b),
        tick: a.opening,
        second: a.more.length,
        near: !!a.brace,
        far: !!b.brace,
      }
    }
    const rows = [
      run(0.08, false),
      run(-0.08, false, 'cylinder'),
      run(0.08, false, 'box', 0, false),
      run(0.63, false),
      run(0.08, true),
      run(0.63, true),
      run(0, false),
    ]
    for (let phase = 1; phase < 10; phase++) rows.push(run(0.08, false, 'box', phase))
    return { rows, open: compare(false), closed: compare(true) }
  }, !!process.argv[2])
  const { rows, open, closed } = results
  console.log(JSON.stringify({ open, closed, rows: rows.map(({ tape, ...r }) => r) }))
  assert(open.views >= 3 && closed.views >= 3)
  assert.equal(open.same, false)
  assert.equal(closed.same, true)
  assert(open.near && !open.far && !closed.near && !closed.far)
  assert.equal(open.tick, 20)
  assert.equal(open.second, 1)
  for (const row of rows) assert(row.settled)
  for (const i of [0, 1]) {
    assert.equal(rows[i].reacted.tick, 11)
    assert.equal(rows[i].reacted.side, i === 0 ? 1 : -1)
    assert(rows[i].peak > 0.105)
    assert.deepEqual(rows[i].hits, [])
  }
  assert.equal(rows[2].hits[0][1], 'head')
  assert.equal(rows[2].reacted.tick, rows[2].hits[0][0])
  for (const i of [3, 4, 5]) assert(!rows[i].reacted && !rows[i].hits.length)
  assert(rows[6].reacted.tick < rows[6].hits[0][0])
  const phases = [rows[0], ...rows.slice(7)]
  assert(phases.every((r, i) => r.reacted.tick === 11 + i))
  assert.equal(phases.filter((r) => !r.hits.length).length, 9)
  if (process.argv[2]) {
    const tape = rows[0].tape
    const replay = new Replay(tape)
    assert(replay.at(28).people[0].brace)
    await mkdir(process.argv[2], { recursive: true })
    await writeFile(join(process.argv[2], 'day.json'), JSON.stringify(tape))
  }
})
