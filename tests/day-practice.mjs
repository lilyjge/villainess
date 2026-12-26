import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import layout from './fixtures/workroom.json' with { type: 'json' }
import writing from './fixtures/lettering.json' with { type: 'json' }
import roles from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const trials = await page.evaluate(
    async ({ layout, writing, roles }) => {
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { Rounds } = await import('/src/day/rounds.ts')
      const { Practice } = await import('/src/day/practice.ts')
      const { Replay } = await import('/src/day/tape.ts')
      const { entries } = await import('/src/day/journal.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function trial(action, covered, second) {
        const setting = structuredClone(action === 'write' ? writing : layout)
        const residents = roles.map((p) => ({ ...p, knownPlaces: [] }))
        const item = setting.room.items[0]
        if (second) item.color = 0xb31d3d
        Object.assign(setting.stations[0], {
          x: 12.877,
          z: -9.76,
          gaze: { pitch: 0.81, yaw: -0.26 },
        })
        if (covered)
          setting.room.panels.push({
            x: 13,
            z: -10.11,
            y: 0,
            width: 2,
            depth: 0.016,
            height: 2.3,
            loss: 5,
          })
        const run = new Rounds(residents, 109, setting)
        const s = run.world.state
        const [a, b] = s.people
        const practice = new Practice(run)
        practice.guide(0)
        eyes.arrange(s)
        const request =
          action === 'write'
            ? { action: 'write', hand: 'right', size: 0.038, text: '文' }
            : { action: 'reach', hand: 'right' }
        eyes.present(s, b, 2)
        if (practice.point(eyes, [0.5, 0.5], request)) throw Error('Used the other resident’s view')
        eyes.present(s, a, 2)
        practice.step()
        if (practice.point(eyes, [0.5, 0.5], request)) throw Error('Used an earlier camera pose')
        eyes.present(s, a, 2)
        const image = eyes.renderer.domElement.toDataURL('image/png')
        const xyz = item.location.at
        const pos = v(xyz.x, xyz.y + item.height, xyz.z).project(eyes.camera)
        const uv = [0.5 + 0.5 * pos.x, 0.5 - 0.5 * pos.y]
        if (!uv.every((t) => t > 0 && t < 1)) throw Error('Not in view')
        if (!practice.point(eyes, uv, request)) throw Error('Could not address visible pixels')
        if (eyes.projections.at(a.id, s.tick + 1, uv)) throw Error('Added a decision aim')
        if (!practice.use({ action: 'speak', speech: { volume: 'normal', text: 'Here.' } }))
          throw Error('Speech failed')
        const snapshots = []
        while (s.tick < 240) {
          practice.step()
          snapshots.push(JSON.stringify(s))
        }
        const tape = practice.log.export(residents, setting)
        const replay = new Replay(tape)
        snapshots.forEach((sample, i) => {
          if (JSON.stringify(replay.at(i + 2)) !== sample)
            throw Error('Different state at ' + (i + 2))
        })
        return {
          image,
          uv,
          covered,
          second,
          action,
          speech: tape.turns.find((t) => t.speech).speech.text,
          steps: snapshots.length,
          events: entries(tape)
            .filter((e) => e.kind === 'contact')
            .map((e) => e.words),
          owner: s.items[0].location.owner,
          ink: s.items[0].marks?.map((m) => m.char).join(''),
        }
      }
      return ['write', 'reach'].flatMap((action) =>
        [false, true].map((covered) => {
          const { image, ...plain } = trial(action, covered, false)
          const { image: other, ...second } = trial(action, covered, true)
          return { same: image === other, plain, second }
        }),
      )
    },
    { layout, writing, roles },
  )
  for (const { plain, second, same } of trials) {
    assert.equal(same, plain.covered)
    assert.deepEqual(plain.uv, second.uv)
    for (const t of [plain, second]) {
      assert.equal(t.speech, 'Here.')
      assert.equal(t.events.length, t.covered ? 0 : 1, JSON.stringify(t))
      if (t.action === 'reach') assert.equal(t.owner, t.covered ? undefined : 'a')
      else assert.equal(t.ink, t.covered ? '' : '文')
    }
  }
  console.log(
    'Eight on-screen reach and writing trials, paired images and 1,912 replayed poses match.',
  )
})
