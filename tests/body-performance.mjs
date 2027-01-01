import { offline, out } from './body-page.mjs'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { workload } from '../src/content/workload.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
const joints = process.argv.includes('--joints')
const prefix = out + (joints ? 'performance-joints' : 'performance')
const report = {
  balance: joints ? 'joints' : 'assisted',
  rate: baseRate,
  clock: hz,
  eye: [448, 280, 6],
  cases: [],
}
await offline(
  async (page) => {
    const system = await page.evaluate(() => {
      palace.film(true)
      const gl = palace.lens.renderer.getContext(),
        ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        browser: navigator.userAgent,
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      }
    })
    Object.assign(report, system)
    console.log(system)
    for (const [n, follow] of [
      [1, false],
      [5, false],
      [10, false],
      [5, true],
    ]) {
      const s = workload(n)
      if (joints) for (const person of s.fixture.people) person.balance = 'joints'
      await page.evaluate(
        ({ s, follow, n }) => {
          palace.load(s)
          palace.seek(118)
          const { lens } = palace
          if (follow) palace.frame('Follow')
          else {
            lens.camera.position.set(
              n === 1 ? 1.7 : 2.35,
              n === 1 ? 1.65 : 3.26,
              n === 1 ? 4.55 : 5.85,
            )
            lens.controls.target.set(0, 0.99, n === 1 ? 1.3 : n === 5 ? 0.5 : -0.55)
            lens.controls.update()
          }
          palace.render()
        },
        { s, follow, n },
      )
      const result = await page.evaluate(
        async ({ n, follow }) => {
          const { lens, eyes, run } = palace
          const gl = lens.renderer.getContext()
          const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
          // Warm shaders, poses and both camera paths before measuring.
          for (let i = 0; i < 15; i++) {
            await raf()
            run.advance(2)
            lens.draw(run.w)
          }
          const { w } = run
          const times = [],
            pending = [],
            positions = w.rigs.map(() => [Infinity, -Infinity])
          let minHeight = Infinity,
            minContacts = Infinity,
            drawMs = 0,
            maxBacklog = 0,
            completed = 0
          const initial = {
            tick: w.tick,
            images: eyes.exposures,
            eyeMs: eyes.ms,
            solve: run.solverTime,
          }
          let prior = await raf(),
            start = prior
          // Exactly 5 simulated seconds. Two ticks per frame measures headroom
          // above 30 fps or the deficit below it, without adaptive detail or drops.
          for (let frame = 0; frame < 150; frame++) {
            run.advance(2)
            minContacts = Math.min(minContacts, w.contacts.length)
            for (let j = 0; j < n; j++) {
              const [x, y] = w.at('loose' + (2 * j + 1))
              minHeight = Math.min(y, minHeight)
              positions[j][0] = Math.min(x, positions[j][0])
              positions[j][1] = Math.max(x, positions[j][1])
            }
            let t = performance.now()
            lens.draw(w)
            drawMs += performance.now() - t
            while (
              pending.length &&
              gl.getSyncParameter(pending[0], gl.SYNC_STATUS) === gl.SIGNALED
            ) {
              gl.deleteSync(pending.shift())
              completed++
            }
            maxBacklog = Math.max(maxBacklog, pending.length)
            pending.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0))
            const now = await raf()
            times.push(now - prior)
            prior = now
          }
          for (const sync of pending) gl.deleteSync(sync)
          if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL error in benchmark')
          const sorted = times.slice().sort((a, b) => a - b)
          const wall = prior - start,
            physics = run.solverTime - initial.solve,
            eyeMs = eyes.ms - initial.eyeMs,
            images = eyes.exposures - initial.images
          const sim = (w.tick - initial.tick) / 60
          return {
            n,
            follow,
            width: gl.drawingBufferWidth,
            height: gl.drawingBufferHeight,
            sim,
            wall,
            images,
            solverMsPerTick: physics / (sim * 60),
            physicsMsPerSimSecond: physics / sim,
            eyeMsPerImage: eyeMs / images,
            eyeMsPerSimSecond: eyeMs / sim,
            drawSubmitMsPerFrame: drawMs / times.length,
            frames: times.length,
            fps: (times.length * 1000) / wall,
            median: sorted[74],
            p95: sorted[142],
            worst: sorted.at(-1),
            simPerWall: (sim * 1000) / wall,
            minHeight,
            minContacts,
            minTravel: Math.min(...positions.map(([a, b]) => b - a)),
            maxBacklog,
            completed,
            triangles: lens.renderer.info.render.triangles,
            modelCalls: 0,
            retries: 0,
            times,
          }
        },
        { n, follow },
      )
      const { times, ...metrics } = result
      console.log(metrics)
      report.cases.push(result)
      await page.screenshot({ path: prefix + '-' + n + (follow ? '-follow' : '') + '.png' })
      await writeFile(prefix + '.json', JSON.stringify(report, null, 2))
      assert(result.width === 1920 && result.height === 1080 && result.images === n * 30)
      assert(result.minHeight > 1.14 && result.minTravel > 0.2 && result.minContacts > 8 * n)
      assert(result.completed > result.frames * 0.9)
    }
  },
  1920,
  1080,
)
