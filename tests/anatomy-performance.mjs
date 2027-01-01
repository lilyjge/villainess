// Short, fixed-work check. One browser and one world at a time. Includes
// the private views, which are usually more costly than drawing the scene.
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { offline } from './body-page.mjs'
import { anatomyStudy, angles, opposition } from '../src/content/anatomy.ts'
import { adult } from '../src/physical/human/body.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
import { timing } from '../src/physical/senses.ts'

const output = 'test-results/anatomy/'
await mkdir(output, { recursive: true })
const results = []
const width = 1920,
  height = 1080
const report = { width, height, hz, rate: baseRate, eye: timing.eye, results }
const study = (n) => {
  const s = structuredClone(anatomyStudy)
  s.fixture.people = Array.from({ length: n }, (_, i) =>
    adult({
      x: n === 1 ? 0 : ((i % 5) - 2) * 0.92 + (i >= 5 ? 0.25 : 0),
      z: i >= 5 ? -1.24 : 0,
    }),
  )
  s.camera = {
    eye: n === 1 ? [1, 1.27, 3.5] : [0.8, 2.05, 4.5],
    target: [0, 0.85, n === 10 ? -0.5 : 0],
  }
  for (let actor = 0; actor < n; actor++) {
    const side = actor % 2 ? 'L' : 'R'
    const pose = angles({ elbow: 75, spread: 13, pronate: 43, ...opposition.Index }, side)
    for (const [joint, value] of Object.entries(pose))
      s.commands.push({
        kind: 'joint',
        joint,
        actor,
        value,
        mode: 'position',
        at: actor % 4,
        fade: 52,
        duration: 120,
      })
  }
  return s
}
await offline(
  async (page) => {
    Object.assign(
      report,
      await page.evaluate(() => {
        palace.film(true)
        const gl = palace.lens.renderer.getContext(),
          ext = gl.getExtension('WEBGL_debug_renderer_info')
        return {
          renderer: ext
            ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
            : gl.getParameter(gl.RENDERER),
          browser: navigator.userAgent,
        }
      }),
    )
    for (const n of [1, 5, 10]) {
      const result = await page.evaluate(async (s) => {
        palace.load(s)
        palace.frame('Scene')
        const { lens, eyes, run } = palace,
          gl = lens.renderer.getContext(),
          heads = run.w.rigs.map((_, i) => 'p' + i + '_Head')
        const next = () => new Promise((done) => requestAnimationFrame(done))
        const draw = () => {
          run.advance(2)
          palace.render()
        }
        for (let i = 0; i < 7; i++) {
          await next()
          draw()
        }
        gl.finish()
        const initial = {
          tick: run.w.tick,
          eyes: eyes.exposures,
          ms: eyes.ms,
          solver: run.solverTime,
          draws: lens.renderer.info.render.frame,
        }
        const start = performance.now()
        for (let i = 0; i < 30; i++) {
          await next()
          draw()
          if (performance.now() - start > 25000) throw Error('Stopped at the per-scene time budget')
        }
        gl.finish()
        const ms = performance.now() - start,
          frames = lens.renderer.info.render.frame - initial.draws
        const num = (x) => Number(x.toFixed(1))
        return {
          people: heads.length,
          size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          axes: run.w.rigs[0].axes.length,
          frames,
          ticks: run.w.tick - initial.tick,
          exposures: eyes.exposures - initial.eyes,
          ms: num(ms),
          solverMs: num(run.solverTime - initial.solver),
          eyeMs: num(eyes.ms - initial.ms),
          fps: num((frames * 1000) / ms),
          standing: heads.every((name) => run.w.at(name)[1] > 1.3),
        }
      }, study(n))
      console.log(result)
      assert.deepEqual(result.size, [width, height])
      assert.equal(result.frames, 30)
      assert.equal(result.ticks, hz)
      assert.equal(result.exposures, (n * hz) / timing.eye.period)
      assert(result.standing && result.axes === 126)
      results.push(result)
      await writeFile(output + 'performance.json', JSON.stringify(report, null, 2) + '\n')
    }
  },
  width,
  height,
)
