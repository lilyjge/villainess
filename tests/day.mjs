// A repeatable offline run. No subscription flags or local recordings required.
import { spawnSync } from 'node:child_process'

function verify(file, ...args) {
  console.log('Testing', file, ...args)
  const result = spawnSync(process.execPath, ['tests/day-' + file + '.mjs', ...args], {
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

for (const file of [
  'perception',
  'approach',
  'stance',
  'gaze',
  'glances',
  'cadence',
  'looming',
  'motion',
  'watch',
  'follow',
  'follow-local',
  'follow-crossing',
  'follow-court',
  'company',
  'alongside',
  'follow-rate',
  'orient',
  'talkers',
  'listening',
  'response',
  'address',
  'voices',
  'point',
  'gesture',
  'brief-motion',
  'front',
  'greeting',
  'encounters',
  'remarks',
  'courtesy',
  'silent-look',
  'offer',
  'correction',
  'correction-local',
  'cues',
  'lesson',
  'cargo',
  'slide',
  'passing',
  'door',
  'screens',
  'joinery',
  'hall',
  'drape',
  'bend',
  'lean',
  'sleeves',
  'footing',
  'effort',
  'grip',
  'change',
  'dynamics',
  'stability',
  'stroke',
  'physics',
  'sound',
  'drop',
  'writing',
  'seated',
  'face',
  'eyes',
  'detail',
  'first',
  'practice',
  'guide',
  'continue',
  'light',
  'materials',
  'camera',
  'browser',
  'launcher',
])
  verify(file)
verify('footing', '20', '--steps')

verify('launcher', '--stop')
