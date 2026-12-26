import { createInterface } from 'node:readline'
import { visualWorker } from './visual-worker.mjs'

await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { study } = await import('/src/embodiment/study.ts')
    const { loadArchive } = await import('/src/review.ts')
    let trial
    window.exchange = ({ op, options, serial, ticks, answer, last }) => {
      if (op === 'start' && !trial) {
        trial = study(eyes, options)
        return trial.current()
      }
      if (op === 'advance') return trial.advance(serial, ticks)
      if (op === 'drain') return trial.drain()
      if (op === 'refresh') return trial.refresh(serial)
      if (op === 'finishTurn') return trial.finishTurn(serial, answer, last)
      if (op === 'finish') {
        const result = trial.finish()
        result.archive = loadArchive(JSON.stringify(result.archive))
        trial = null
        return result
      }
      throw Error('Unknown study operation')
    }
  })
  for await (const line of createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  })) {
    const result = await page.evaluate((input) => window.exchange(input), JSON.parse(line))
    process.stdout.write(JSON.stringify(result) + '\n')
  }
})
