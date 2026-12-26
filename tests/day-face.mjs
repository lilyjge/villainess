// Hold words and eligibility times fixed while changing the face or head. A stationary
// screen has a low acoustic loss but physically hides the expression.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

const dir = 'test-results/day/views/'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { checks, shots } = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { dayScene, court } = await import('/src/day/room.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { World } = await import('/src/world/world.ts')
      const { Viewer } = await import('/src/viewer.ts')
      const model = (await loadModel('/models/consort-day.glb')).scene
      const eyes = new Eyes(model)
      const canvas = document.createElement('canvas')
      canvas.style = 'display:block;position:fixed;inset:0;width:920px;height:700px'
      document.body.append(canvas)
      const viewer = new Viewer(canvas, model)
      const shots = {}
      const smile = { smile: 0.89, knit: 0, widen: 0, lift: 0.04, holdSeconds: 1.14 }
      const knit = { smile: 0, knit: 0.93, widen: 0, lift: 0, holdSeconds: 1.14 }
      const answer = (face = null, speech = null) => ({
        action: null,
        face,
        speech,
        reconsiderAfterSeconds: 0.5,
      })
      const checks = []
      function run(face, covered, head = null) {
        const trial = dayScene({ ...fixture, pacedSpeech: true, eyeHead: true })
        const s = trial.setup
        s.tables = []
        s.items = []
        Object.assign(s.people[0], { x: 13, z: -9, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.03 } })
        Object.assign(s.people[1], { x: 13, z: -10.3, yaw: 0, gaze: { yaw: 0, pitch: 0.02 } })
        if (covered)
          s.panels.push({ x: 13, z: -9.65, y: 0, width: 6, depth: 0.08, height: 2.4, loss: 3 })
        const view = openShared(eyes, trial, {
          turns: [1, 5],
          intervalTicks: 30,
          decisionTicks: 148,
          openingOnly: true,
        })
        const [who, first] = view.advance(0).arrivals
        const all = [first]
        view.finishTurn(who, { ...answer(face, { volume: 'normal', text: 'Good morning.' }), head })
        view.finishTurn(first, answer())
        while (true) {
          const step = view.advance(240)
          for (const a of step.arrivals) {
            all.push(a)
            view.finishTurn(a, answer())
          }
          if (step.done) break
        }
        const final = view.snapshot()
        view.finish()
        return {
          all,
          finished: final.tick,
          rested: !final.people.some((p) => p.expression || p.head),
        }
      }
      for (const covered of [false, true])
        for (const heads of [false, true]) {
          const move = (axis) => ({ axis, degrees: 17, cycles: 2 })
          const a = run(smile, covered, heads ? move('pitch') : null)
          const b = run(heads ? smile : knit, covered, heads ? move('yaw') : null)
          const strip = (r) =>
            JSON.stringify(r, (key, value) => (key === 'png' ? undefined : value))
          const at = (x, i) => x.all[i].packet.images.at(-1).png
          const different = a.all.map((request, i) => request.packet.images.at(-1).png !== at(b, i))
          const text = a.all.flatMap((q) =>
            q.packet.sensations.filter((s) => s.words).map((s) => s.words),
          )
          checks.push({
            covered,
            heads,
            different,
            ticks: a.all.map((q) => q.packet.tick),
            words: text,
            sameMetadata: strip(a) === strip(b),
            same: JSON.stringify(a) === JSON.stringify(b),
            rested: a.rested && b.rested,
          })
          if (!covered && heads) {
            shots['eyes-nod'] = at(a, 1)
            shots['eyes-shake'] = at(b, 1)
          } else if (!covered) {
            shots['eyes-smile'] = at(a, 2)
            shots['eyes-knit'] = at(b, 2)
          } else shots['eyes-screen'] = at(a, 2)
        }
      const w = new World(court(undefined, true, true, true).setup)
      const s = w.state,
        p = s.people[0]
      p.yaw = 0
      p.gaze = { yaw: 0, pitch: 0.045 }
      viewer.arrange(s)
      viewer.frame('figure', s, 0)
      viewer.lens.direct(0.46, 0.09, 0.025, 0, 0.045, 0)
      const snap = (name, tick) => {
        w.advance(tick - s.tick)
        viewer.draw(s, 0, 0.05, true)
        shots[name] = canvas.toDataURL('image/jpeg', 0.95)
      }
      snap('still', 0)
      w.express(p.id, { ...smile, holdSeconds: 4 })
      snap('smile', 40)
      w.say(p.id, { volume: 'normal', text: 'Good morning.' })
      snap('talk', 65)
      snap('blink', 227)
      w.express(p.id, knit)
      snap('knit', 274)
      w.express(p.id, { ...knit, knit: 0, lift: 0.84 })
      snap('lift', 319)
      w.express(p.id, { ...knit, knit: 0, widen: 0.91 })
      snap('wide', 365)
      w.advance(130)
      for (const axis of ['pitch', 'yaw', 'roll']) {
        const start = s.tick
        w.gesture(p.id, { axis, degrees: 16, cycles: 1 })
        snap(axis, start + (axis === 'pitch' ? 20 : axis === 'yaw' ? 13 : 36))
        w.advance(80)
      }
      return { checks, shots }
    },
    { setting, residents },
  )
  console.log(checks)
  for (const [key, value] of Object.entries(shots))
    await writeFile(
      dir + 'expression-' + key + (key.startsWith('eyes-') ? '.png' : '.jpg'),
      Buffer.from(value.split(',')[1], 'base64'),
    )
  for (const c of checks) {
    assert.ok(c.rested)
    assert.deepEqual(c.ticks, [0, 30, 60, 90, 120])
    assert.equal(c.different[0], false)
    assert.equal(c.different[2], !c.covered)
    assert.equal(c.same, c.covered)
    assert.ok(c.sameMetadata)
    if (c.heads && !c.covered) assert.deepEqual(c.different, [false, true, true, true, false])
    assert.deepEqual(c.words, ['Good morning.'])
  }
})
