import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'vite'
import { out } from './body-page.mjs'

// Run the pixel comparison on the saved exposures. This avoids replaying
// twelve long walks when only the last, visual choice needs checking.
export async function checkLandings(page, runs) {
  const dir = out + 'control/'
  const bundle = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'src/operation/surface.ts', name: 'Surface', formats: ['iife'] },
    },
  })
  const code = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code
  await page.evaluate(code + '; window.checkSurface = Surface.clearPoint')
  const picture = async (id) => 'data:image/png;base64,' + (await readFile(dir + id, 'base64'))
  const archive = async (r) => JSON.parse(await readFile(dir + r.archive, 'utf8'))
  const sources = runs.filter((r) => ['retry', 'steady'].includes(r.policy) && r.mode === 'pixel')
  assert.equal(sources.length, 16)
  for (const r of sources) {
    const grasp = r.decisions.findLast((d) => d.action === 'grasp')
    const place = r.decisions.at(-1)
    assert(place.landing && place.action === 'place')
    const uv = await page.evaluate(
      async ({ before, current, uv }) => {
        const decode = async (src) => {
          const img = new Image()
          img.src = src
          await img.decode()
          const { width, height } = img
          const ctx = new OffscreenCanvas(width, height).getContext('2d')
          ctx.drawImage(img, 0, 0)
          return { width, height, rgba: ctx.getImageData(0, 0, width, height).data }
        }
        return window.checkSurface(await decode(before), await decode(current), uv)
      },
      { before: await picture(grasp.eye), current: await picture(place.eye), uv: place.landing },
    )
    if (r.policy === 'steady') {
      assert.deepEqual(uv, place.landing, r.key)
      continue
    }
    const trial = runs.find(
      (t) => t.layout === r.layout && t.rate === r.rate && t.policy === 'clear',
    )
    assert(trial.transfer && trial.finish === r.finish)
    assert.deepEqual(trial.decisions.at(-1).landing, uv)
    assert.equal(r.decisions.length, trial.decisions.length)
    for (const [i, d] of r.decisions.entries()) {
      const next = trial.decisions[i]
      const omit = ({ eye, landing, ...rest }) => rest
      assert.deepEqual(omit(d), omit(next))
      assert((await readFile(dir + d.eye)).equals(await readFile(dir + next.eye)), d.eye)
    }
    const a = await archive(r),
      b = await archive(trial)
    assert.deepEqual(a.initial, b.initial)
    const prefix = (x) => x.edits.filter((e) => e.tick < place.submitted)
    assert.deepEqual(prefix(a), prefix(b))
    if (r.layout === 'shift3') {
      assert.deepEqual(uv, place.landing)
      assert.deepEqual(a.current, b.current)
    } else {
      assert(!r.transfer && r.lostTick)
      assert.notDeepEqual(uv, place.landing)
      const height = (x) =>
        x.edits.filter((e) => e.tick === place.submitted && e.pixel)[1].order.wrist[1]
      assert(height(a) - height(b) > 0.2)
    }
  }
  console.log(
    'Matched 12 unobstructed placement pixels, four corrected replay inputs and both unchanged controls',
  )
}
