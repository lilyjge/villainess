// Capture the actual spectator camera. The review can switch examples
// without starting another physical world or a WebGL context.
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { labStamp } from './body-cache.mjs'
import { cards } from './body-cards.mjs'
import { offline, out } from '../tests/body-page.mjs'
const dir = out + 'scenes/'
const { values } = parseArgs({
  options: { resume: { type: 'boolean' }, limit: { type: 'string' } },
})
const limit = values.limit === undefined ? Infinity : Number(values.limit)
assert(limit === Infinity || (Number.isSafeInteger(limit) && limit > 0))
const stamp = await labStamp(import.meta.filename)
const index = dir + 'index.json'
const saved = await readFile(index, 'utf8').then(JSON.parse, (e) => {
  if (e.code !== 'ENOENT') throw e
  return {}
})
const list = await cards()
await mkdir(dir, { recursive: true })
let done = 0
await offline(
  async (page) => {
    await page.evaluate(() => palace.film(true))
    for (const group of list)
      for (const item of group.items) {
        const path = dir + item.shot
        if (done === limit) return
        const key = JSON.stringify([stamp, group.id, item.setup, item.tick])
        if (
          values.resume &&
          saved[item.shot] === key &&
          (await stat(path).catch(() => null))?.size > 0
        )
          continue
        const jpg = await page.evaluate(
          ({ setup, tick, id }) => {
            const { study, balance, delay } = setup
            const source = palace.study(study)
            const settings = { rate: 720 }
            if (balance) settings.balance = balance
            if (delay !== undefined) settings.senseDelay = delay
            palace.load(source, settings)
            palace.seek(tick)
            const scene = id === 'eyes' ? 'Portrait' : 'Scene'
            palace.frame(scene)
            return palace.lens.renderer.domElement.toDataURL('image/jpeg', 0.94)
          },
          { ...item, id: group.id },
        )
        assert(jpg.startsWith('data:image/jpeg;') && jpg.length > 4000)
        await writeFile(path + '.part', Buffer.from(jpg.split(',')[1], 'base64'))
        await rename(path + '.part', path)
        saved[item.shot] = key
        await writeFile(index + '.part', JSON.stringify(saved) + '\n')
        await rename(index + '.part', index)
        done++
        console.log(item.shot, item.title, 'tick', item.tick)
      }
  },
  1056,
  660,
)
console.log(done, 'new views in', dir)
