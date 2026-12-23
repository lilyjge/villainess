// Local, sequential JSON lines channel. The browser never handles provider
// credentials. Only an explicit action message can advance a pending trial.
import { createInterface } from 'node:readline'
import { visualWorker } from './visual-worker.mjs'

await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { openExperiment } = await import('/src/agent/experiment.ts')
    const { loadArchive } = await import('/src/review.ts')
    let trial
    window.exchange = ({ op, scene, mode, detail, answer }) => {
      if (op === 'start') {
        trial = openExperiment(eyes, scene, mode, detail)
        return trial.input()
      }
      if (!trial) throw Error('No active trial')
      if (op === 'act') return trial.act(answer)
      if (op === 'finish') {
        const archive = loadArchive(JSON.stringify(trial.archive()))
        const result = { archive, counts: trial.counts() }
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
