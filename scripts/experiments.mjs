// Local, sequential JSON lines channel. The browser never handles provider
// credentials. Time advances only on explicit clock or action messages.
import { createInterface } from 'node:readline'
import { visualWorker } from './visual-worker.mjs'

await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { openExperiment } = await import('/src/agent/experiment.ts')
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const { loadArchive } = await import('/src/review.ts')
    let trial
    window.exchange = ({ op, scene, mode, detail, answer, schedule, serial, ticks, last }) => {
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
