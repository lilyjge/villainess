import { offline, out } from './body-page.mjs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { workload } from '../src/content/workload.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
import { idle, profileFollow } from '../scripts/body-profile.mjs'
// The lower rate is an explicit operating-point comparison. It uses the
// same renderer, body, commands and private eye cadence. Keep its results
// separate so it cannot replace the reference benchmark.
const rateArg = process.argv.find((v) => v.startsWith('--rate='))
const rate = rateArg ? Number(rateArg.slice(7)) : baseRate
const joints = process.argv.includes('--joints')
const detailed = process.argv.includes('--detailed')
const profile = process.argv.includes('--profile')
assert(!(joints && detailed), 'Choose either --joints or --detailed')
assert(
  rate === baseRate || (rate === 480 && detailed && !profile),
  'Use --detailed --rate=480 for the lower rate',
)
const dir = profile ? '../physical/profile/' : ''
if (profile) {
  await mkdir(out + dir, { recursive: true })
  await copyFile(out + 'Body.html', out + dir + 'Body.html')
}
const prefix =
  out +
  dir +
  (detailed ? 'performance-detailed' : joints ? 'performance-joints' : 'performance') +
  (rate === baseRate ? '' : '-' + rate)
const report = {
  balance: detailed ? 'delayed' : joints ? 'joints' : 'assisted',
  presentation: 'Film mode with one palace.render() per frame',
  ...(detailed ? { fingers: true, eyes: true, tighten: true, senseDelay: 1 } : {}),
  rate,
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
      if (profile && !follow) continue
      const s = workload(n)
      if (rate !== baseRate) s.fixture.substeps = rate / hz
      if (joints) for (const person of s.fixture.people) person.balance = 'joints'
      if (detailed)
        for (const [actor, person] of s.fixture.people.entries()) {
          Object.assign(person, {
            fingers: true,
            eyes: true,
            tighten: true,
            balance: 'delayed',
            senseDelay: 1,
          })
          // Look in the direction of each step. Preserve the tray, arm and gait inputs.
          for (const [at, value] of [
            [140, 0.24],
            [320, -0.24],
          ])
            s.commands.push({
              actor,
              at,
              kind: 'joint',
              joint: 'eyeYaw',
              mode: 'position',
              value,
              duration: 155,
              fade: 30,
            })
        }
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
      assert.equal(await page.evaluate(() => palace.run.w.spec.substeps), rate / hz)
      if (follow) report.idle = await idle(page)
      const result = await page.evaluate(
        async ({ n, follow, detailed }) => {
          const { lens, eyes, run } = palace
          const gl = lens.renderer.getContext()
          const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
          // Warm shaders, poses and both camera paths before measuring.
          for (let i = 0; i < 15; i++) {
            await raf()
            run.advance(2)
            palace.render()
          }
          const { w } = run
          const times = [],
            costs = { solver: [], eyes: [], otherPlayback: [], drawSubmit: [], work: [] },
            pending = [],
            positions = w.rigs.map(() => [Infinity, -Infinity])
          let outward
          let minHeight = Infinity,
            minContacts = Infinity,
            drawMs = 0,
            maxBacklog = 0,
            completed = 0
          const initial = {
            tick: w.tick,
            images: eyes.exposures,
            draws: lens.renderer.info.render.frame,
            eyeMs: eyes.ms,
            solve: run.solverTime,
          }
          let prior = await raf(),
            start = prior
          // Exactly 5 simulated seconds. Two ticks per frame measures headroom
          // above 30 fps or the deficit below it, without adaptive detail or drops.
          for (let frame = 0; frame < 150; frame++) {
            const solve = run.solverTime,
              eye = eyes.ms,
              before = performance.now()
            run.advance(2)
            const advanced = performance.now() - before
            const solver = run.solverTime - solve,
              capture = eyes.ms - eye
            costs.solver.push(solver)
            costs.eyes.push(capture)
            costs.otherPlayback.push(advanced - solver - capture)
            if (detailed && w.tick === 292) {
              outward = w.rigs.map((r, i) => ({
                x: w.at('p' + i + '_Hips')[0] - w.fixture.people[i].x,
                yaw: w.data.qpos[r.axes.find((a) => a.name === 'eyeYaw').q],
              }))
            }
            minContacts = Math.min(minContacts, w.contacts.length)
            for (let j = 0; j < n; j++) {
              const [x, y] = w.at('loose' + (2 * j + 1))
              minHeight = Math.min(y, minHeight)
              positions[j][0] = Math.min(x, positions[j][0])
              positions[j][1] = Math.max(x, positions[j][1])
            }
            const t = performance.now()
            // The viewer marks a frame clean after camera changes during
            // follow. Direct lens.draw calls leave a second render pending.
            palace.render()
            const draw = performance.now() - t
            drawMs += draw
            costs.drawSubmit.push(draw)
            costs.work.push(advanced + draw)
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
          const phaseMsPerFrame = {}
          for (const [name, samples] of Object.entries(costs)) {
            samples.sort((a, b) => a - b)
            phaseMsPerFrame[name] = {
              mean: samples.reduce((a, b) => a + b, 0) / samples.length,
              median: samples[74],
              p95: samples[142],
              worst: samples.at(-1),
            }
          }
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
            draws: lens.renderer.info.render.frame - initial.draws,
            fps: (times.length * 1000) / wall,
            median: sorted[74],
            p95: sorted[142],
            worst: sorted.at(-1),
            overBudget: times.filter((t) => t > 1000 / 30).length,
            phaseMsPerFrame,
            outward,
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
        { n, follow, detailed },
      )
      await page.screenshot({ path: prefix + '-' + n + (follow ? '-follow' : '') + '.png' })
      assert.equal(result.draws, result.frames)
      if (profile) {
        report.profile = await profileFollow(page)
        console.log({ idle: report.idle, profile: report.profile })
      }
      if (detailed) {
        // The original five-second sample stops at 448. Let the return step
        // land with all sensors running outside the measured time window.
        result.motion = await page.evaluate((outward) => {
          const { run } = palace,
            { w } = run
          run.advance(474 - w.tick)
          return w.rigs.map((r, i) => ({
            outward: outward[i].x,
            returned: w.at('p' + i + '_Hips')[0] - w.fixture.people[i].x,
            eyeSweep: outward[i].yaw - w.data.qpos[r.axes.find((a) => a.name === 'eyeYaw').q],
            height: w.at('loose' + (2 * i + 1))[1],
          }))
        }, result.outward)
      }
      delete result.outward
      const { times, ...metrics } = result
      console.log(metrics)
      report.cases.push(result)
      await writeFile(prefix + '.json', JSON.stringify(report, null, 2))
      assert(result.width === 1920 && result.height === 1080 && result.images === n * 30)
      assert(result.minHeight > 1.14 && result.minTravel > 0.2 && result.minContacts > 8 * n)
      assert(result.completed > result.frames * 0.9)
      if (detailed)
        for (const m of result.motion)
          assert(
            m.outward > 0.2 && Math.abs(m.returned) < 0.06 && m.height > 1.14 && m.eyeSweep > 0.4,
          )
    }
  },
  1920,
  1080,
  dir + 'Body.html',
)
