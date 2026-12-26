// Check whether an attached frame could actually distinguish the guide's
// hands. Use the recorded observer pose, including any model-chosen turn.
// This post-hoc counterfactual has no path back to the decision model.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { visualWorker } from '../scripts/visual-worker.mjs'

const root = process.argv[2] ?? 'test-results/continuous'
const read = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))
const character = existsSync(join(root, 'timeline.json'))
const { trials } = await read(character ? 'timeline.json' : 'baseline.json')
if (character) {
  for (const t of trials) {
    t.scene = t.settings.scene
    if (t.scene.task === 'watch') t.watch = t.measures
    else if (t.scene.task === 'gates' && t.scene.motion !== 'incidental')
      t.score = { signalSupplied: true }
    else continue
    const samples = new Map(t.samples.filter((s) => s.src).map((s) => [s.frame, s]))
    t.steps = t.calls.map((c) => ({
      input: { images: (c.packet?.images ?? []).map((im) => samples.get(im.frame)) },
    }))
  }
}
const results = []
await visualWorker(async (page) => {
  for (const trial of trials.filter((t) => t.watch || t.score)) {
    const tape = await read(trial.archive)
    const views = new Map()
    for (const step of trial.steps) {
      for (const im of step.input.images) {
        const state = tape.moments.find((m) => m.state.tick === im.tick)?.state
        // A recalled, unselected picture can be outside the gallery. An
        // actual pointing interval must still be covered by this check.
        if (
          !state &&
          character &&
          !tape.effects.some(
            (e) =>
              e.actor === tape.moments[0].state.people[1].id &&
              e.kind === 'start' &&
              e.command.action === 'point' &&
              e.tick <= im.tick &&
              im.tick < e.tick + e.command.ticks - 1,
          )
        )
          continue
        assert(state)
        if (state.people[1].active?.command.action !== 'point') continue
        views.set(im.tick, { state, im })
      }
    }
    const frames = []
    for (const { state, im } of views.values()) {
      const expected = await readFile(join(root, im.src))
      const { png, changed } = await page.evaluate(
        async ({ initial, state, frame }) => {
          async function render(reverse) {
            eyes.arrange(initial)
            eyes.read(initial, initial.people[0], 1)
            const copy = structuredClone(state)
            const command = copy.people[1].active.command
            if (reverse) command.hand = command.hand === 'left' ? 'right' : 'left'
            const view = eyes.read(copy, copy.people[0], frame)
            const img = new Image()
            img.src = view.png
            await img.decode()
            const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')
            ctx.drawImage(img, 0, 0)
            return {
              png: view.png,
              pixels: new Uint32Array(ctx.getImageData(0, 0, img.width, img.height).data.buffer),
            }
          }
          const actual = await render(false)
          const reversed = await render(true)
          return {
            png: actual.png,
            changed: actual.pixels.reduce((n, v, i) => n + (v !== reversed.pixels[i]), 0),
          }
        },
        { initial: tape.moments[0].state, state, frame: im.frame },
      )
      assert(
        expected.equals(Buffer.from(png.split(',')[1], 'base64')),
        'Rerender differed from the attached view',
      )
      if (trial.score) assert.equal(changed === 0, trial.scene.screen)
      frames.push({ tick: im.tick, src: im.src, changed })
    }
    if (trial.watch) {
      for (const s of trial.watch.signals.filter((s) => s.kind === 'point')) {
        const supplied = frames.some((f) => f.tick >= s.tick && f.tick < s.end)
        assert.equal(supplied, s.step != null)
      }
    }
    if (trial.score?.signalSupplied) assert(frames.length)
    results.push({ name: trial.name, frames })
  }
})
assert(results.length)
await writeFile(join(root, 'visibility.json'), JSON.stringify(results, null, 2) + '\n')
for (const { name, frames } of results)
  console.log(
    name,
    frames.map((f) => f.tick + ' · ' + f.changed + ' px'),
  )
