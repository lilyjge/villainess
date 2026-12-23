import type { Profile } from '../perception/run.ts'
import type { Command, Setup, Voice } from '../world/types.ts'

export const listeners: Setup = {
  people: [
    { id: 'across', x: 0, z: 1.5, yaw: Math.PI, fabric: 0xffa89d },
    { id: 'near', x: 1, z: -0.48, yaw: -Math.PI / 2, fabric: 0x91eee1 },
    { id: 'far', x: 0, z: 5.4, yaw: Math.PI, fabric: 0xf9dd92 },
    { id: 'speaker', voice: 'contralto', x: 0, z: -0.48, yaw: 0 },
  ],
  tables: [],
  cases: [],
  items: [],
  panels: [
    {
      x: 0,
      y: 0,
      z: 0,
      width: 2,
      height: 2.4,
      depth: 0.08,
      loss: 27,
      open: false,
      finish: 'lattice',
    },
  ],
}

export const names = new Map([['contralto', 'my neighbour']])
export const speakingProfiles = new Map<string, Profile>(
  listeners.people
    .slice(0, 3)
    .map((p) => [p.id, { context: { goal: '', places: [], memories: [] }, familiar: names }]),
)
export const normal: Voice = { volume: 'normal', text: 'The bell has rung.' }
export const quiet: Voice = { ...normal, volume: 'whisper' }
export const conversation: Command[] = [
  { action: 'speak', voice: normal, ticks: 65 },
  { action: 'speak', voice: quiet, ticks: 65 },
  { action: 'open', hand: 'left', at: { x: 0, y: 1.15, z: 0 } },
  { action: 'speak', voice: normal, ticks: 75 },
  { action: 'speak', voice: quiet, ticks: 85 },
]
