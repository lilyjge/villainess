// Prepare views for the visual check on a fresh checkout, entirely offline.
// Launching the page never starts a subscription session.
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
if (['left', 'right'].some((side) => !existsSync('test-results/senses/visible-' + side + '.png')))
  run(process.execPath, ['tests/perception.mjs'])
run('.venv/bin/python', ['-B', '-m', 'host.launcher', ...process.argv.slice(2)])
