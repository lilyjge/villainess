import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { controller } from '../scripts/room-mind.mjs'
import { room } from '../src/room/setup.ts'

await visualWorker(async (page, { browser }) => {
  const choose = await controller(browser)
  const begin = (setup) =>
    page.evaluate(async (setup) => {
      const { inhabit } = await import('/src/room/body.ts')
      window.session = inhabit(setup, eyes)
      return session.see()
    }, setup)
  const act = (move) => page.evaluate((move) => session.act(move), move)
  let view = await begin(room)
  for (const input of [
    { skill: 'pick' },
    { walk: [1.36, 2.55] },
    { walk: [0, 1.57] },
    { turn: -142 },
    { skill: 'near' },
    { pitch: 54 },
    { turn: -24 },
    { skill: 'pick' },
  ]) {
    const move = input.skill ? await choose(input, view) : input
    assert.ok(move)
    view = await act(move)
    if (view.frame === 2) assert.equal(view.body.hands.right, 'empty')
  }
  assert.equal(view.body.hands.left, 'light load')
  assert.equal(view.body.last, 'grasp')
  assert.equal(view.cues.at(-1).site, 'left hand')
  // A different object, moved to a new table, with only colour varied.
  async function trial(color, hidden) {
    const setup = {
      people: [{ id: 'resident', x: 0, z: 1.5, yaw: Math.PI, gaze: { pitch: 0.85, yaw: 0 } }],
      tables: [{ x: 0, y: 0, z: 0.8, width: 1.1, depth: 0.6, height: 1.06 }],
      items: [
        {
          id: 'block',
          label: 'block',
          width: 0.07,
          depth: 0.07,
          height: 0.07,
          kg: 0.28,
          grip: 0.07,
          color,
          location: { at: { x: 0.1, y: 1.06, z: 1 } },
        },
      ],
      cases: [],
      panels: hidden
        ? [{ x: 0, y: 0, z: 1.11, width: 1.4, depth: 0.02, height: 2, loss: 16, finish: 'plaster' }]
        : [],
    }
    const input = await begin(setup)
    const move = await choose({ skill: 'pick' }, input)
    const result = move ? await act(move) : null
    return { input, move, result }
  }
  const red = 0xe81429,
    blue = 0x1439e8
  const seen = await trial(red, false)
  assert.equal(seen.result?.body.hands.right, 'light load')
  assert.equal((await trial(blue, false)).move, null)
  const hidden = await trial(red, true)
  assert.equal(hidden.move, null)
  assert.deepEqual(hidden, await trial(blue, true))
  console.log('Room, alternate load and matched occlusion passed')
})
