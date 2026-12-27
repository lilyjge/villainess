import { controller } from './room-mind.mjs'
import { visualWorker } from './visual-worker.mjs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'

const dir = 'test-results/room'
await mkdir(dir, { recursive: true })
const previous = process.argv.includes('--resume')
  ? JSON.parse(await readFile(dir + '/take.json', 'utf8'))
  : []
await visualWorker(async (page, { browser }) => {
  const choose = await controller(browser)
  let view = await page.evaluate(async (previous) => {
    const { room } = await import('/src/room/setup.ts')
    const { inhabit } = await import('/src/room/body.ts')
    window.session = inhabit(room, window.eyes, previous)
    return session.see()
  }, previous)
  async function show() {
    const { png, ...rest } = view
    const image = Buffer.from(png.split(',')[1], 'base64')
    await writeFile(dir + '/eye.png', image)
    await writeFile(dir + '/' + (previous.length + view.frame) + '.png', image)
    await writeFile(
      dir + '/take.json',
      JSON.stringify(await page.evaluate(() => session.tape), null, 2),
    )
    console.log(JSON.stringify(rest))
  }
  await show()
  for await (const line of createInterface({ input: process.stdin })) {
    if (line === 'quit') {
      process.stdin.pause()
      break
    }
    try {
      const input = JSON.parse(line)
      const act = async (move) => {
        view = await page.evaluate((m) => session.act(m), move)
        await show()
        return view
      }
      if (input.skill) {
        const move = await choose(input, view)
        console.log(move)
        if (move) await act(move)
      } else await act(input)
    } catch (error) {
      console.error(error.message)
    }
  }
})
