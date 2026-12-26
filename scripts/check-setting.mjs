// Cheap layout check before the host is allowed to initiate a subscription
// session. Use the exact same configuration and World checks as the worker.
import { readFileSync } from 'node:fs'
import { dayScene } from '../src/day/room.ts'
import { World } from '../src/world/world.ts'

try {
  const scene = JSON.parse(readFileSync(0, 'utf8'))
  new World(dayScene(scene).setup)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
