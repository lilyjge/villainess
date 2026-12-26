// Local, sequential JSON lines channel. The browser never handles provider
// credentials. Time advances only on explicit clock or action messages.
import { createInterface } from 'node:readline'
import { visualWorker } from './visual-worker.mjs'

await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { openExperiment } = await import('/src/agent/experiment.ts')
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const { openShared } = await import('/src/agent/shared.ts')
    const { social } = await import('/src/content/social.ts')
    const { loadArchive } = await import('/src/review.ts')
    const { court } = await import('/src/day/room.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    let trial, dayEyes, watching
    function show(result) {
      if (watching) result.spectator = trial.snapshot()
      return result
    }
    window.exchange = ({
      op,
      scene,
      mode,
      detail,
      answer,
      schedule,
      serial,
      ticks,
      last,
      route,
      until,
      closeAdmissions,
    }) => {
      if (op === 'startShared') {
        if (trial) throw Error('Unfinished trial')
        watching = scene.task === 'day'
        if (watching) {
          return (async () => {
            dayEyes ??= new Eyes((await loadModel('/models/consort-day.glb')).scene)
            trial = openShared(
              dayEyes,
              court(scene.residents, !!scene.decorate, !!scene.responsive),
              schedule,
            )
            return show(trial.advance(0))
          })()
        }
        trial = openShared(eyes, social(scene), schedule)
        return trial.advance(0)
      }
      if (trial?.observe) {
        if (watching && closeAdmissions) trial.closeAdmissions()
        if (op === 'advanceShared') return show(trial.advance(until))
        if (op === 'observeShared') return trial.observe(route)
        if (op === 'finishSharedTurn') return show(trial.finishTurn(route, answer))
        if (op !== 'endShared') throw Error('Expected a shared trial operation')
        const result = trial.finish()
        result.archive = loadArchive(JSON.stringify(result.archive))
        trial = undefined
        return result
      }
      if (op === 'start') {
        if (trial?.respond && trial.input()) throw Error('Unresolved decision')
        trial = schedule
          ? openContinuous(eyes, scene, schedule, detail)
          : openExperiment(eyes, scene, mode, detail)
        return schedule?.policy === 'deliberate' ? trial.current() : trial.input()
      }
      if (!trial) throw Error('No active trial')
      if (op === 'drain') return trial.drain()
      if (op === 'refresh') return trial.refresh(serial)
      if (op === 'finishTurn') return trial.finishTurn(serial, answer, last)
      if (op === 'act') return trial.act(answer)
      if (op === 'advance') return trial.advance(serial, ticks)
      if (op === 'respond') return trial.respond(serial, answer, last)
      if (op === 'finish') {
        const archive = loadArchive(JSON.stringify(trial.archive()))
        const result = { archive, counts: trial.counts(), renderMs: trial.renderTime() }
        trial = undefined
        return result
      }
      throw Error('Unknown worker operation')
    }
  })
  const commands = createInterface({ input: process.stdin, crlfDelay: Infinity })
  for await (const line of commands) {
    const result = await page.evaluate((input) => window.exchange(input), JSON.parse(line))
    process.stdout.write(JSON.stringify(result) + '\n')
  }
})
