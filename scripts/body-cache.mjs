// A report rebuild embeds new replays but leaves the executable lab,
// optics, model and renderer unchanged. That alone should never force
// another long physics run. Cache only deterministic local inputs.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

export async function labStamp(...files) {
  const body = await readFile('test-results/body/Body.html')
  const tag = Buffer.from('<script type="application/json" id="recordings">')
  const start = body.indexOf(tag)
  const end = start < 0 ? -1 : body.indexOf('</script>', start + tag.length)
  const hash = createHash('sha256')
  if (end < 0) hash.update(body)
  else hash.update(body.subarray(0, start)).update(body.subarray(end))
  for (const path of ['node_modules/playwright-core/browsers.json', ...files])
    hash.update('\0').update(await readFile(path))
  return hash.digest('hex')
}
