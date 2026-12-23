import { mkdir, writeFile } from 'node:fs/promises'
export { visualWorker } from '../scripts/visual-worker.mjs'

export async function saveView(name, png) {
  await mkdir('test-results/senses', { recursive: true })
  return writeFile('test-results/senses/' + name + '.png', Buffer.from(png.split(',')[1], 'base64'))
}
