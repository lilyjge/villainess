import { handoff } from './manipulation.ts'
import type { Study } from './physical.ts'
import { sides, sign } from '../physical/schema.ts'

export const sharingClock = { settle: 230, interrupt: 264, release: 310, lower: 366 }

function share(mode: 'level' | 'lift' | 'block' | 'open', title: string, note: string): Study {
  const s = handoff()
  s.fixture.name = 'Shared tray · ' + title
  s.note = note
  s.camera = { eye: [1.73, 1.61, 0.81], target: [0, 1.22, 0.5] }
  for (const p of s.fixture.people) p.balance = 'delayed'
  if (mode === 'block') {
    const load = s.fixture.objects![1]
    delete load.shape
    load.kg = 0.28
    load.size = [0.072, 0.09, 0.064]
    load.at[2] += 0.02
    load.color = 0xa2452c
  }
  // Raise the initial approach to clear the forearms from the rails.
  // Match wrist targets before shifting the weight and delay release.
  const giver = s.commands.find((c) => c.kind === 'grip' && c.actor === 0)!
  const release = giver.at + giver.duration
  const pause = sharingClock.release - release
  s.duration += pause
  for (const c of s.commands) {
    if (c.kind === 'grip') c.duration += pause
    if (c.kind !== 'reach') continue
    if (c.actor === 0 && c.at === 0) c.wrist[1] += 0.018
    else if (c.at >= release) c.at += pause
    else if (c.actor === 1 && c.at > 0) c.wrist[1] = 1.291
  }
  for (const side of sides) {
    if (mode !== 'level')
      s.commands.push({
        kind: 'reach',
        actor: 1,
        side,
        at: 194,
        wrist: [sign(side) * 0.17, 1.299, 0.37],
        duration: s.duration,
        fade: 27,
      })
    if (mode === 'open')
      s.commands.push({
        kind: 'grip',
        actor: 1,
        side,
        strength: 0,
        at: sharingClock.interrupt,
        duration: s.duration,
        fade: 8,
      })
  }
  s.commands.sort((a, b) => a.at - b.at)
  return s
}

export const sharingStudies: Study[] = [
  share(
    'level',
    'Level wrists',
    'Both wrist targets are level when the receiver closes both hands. Check which way the receiver pushes before release.',
  ),
  share(
    'lift',
    'Take the weight',
    'After closing both hands, the receiver raises each wrist target 8 mm. The giver releases at tick 310.',
  ),
  share(
    'block',
    'Heavier load',
    'Repeat the lift with a 280 g block shifted 2 cm towards the receiver. Both people use the same movements.',
  ),
  share(
    'open',
    'Interrupted exchange',
    'The receiver opens both hands at tick 264. The giver still releases at tick 310. Watch the tray land on the desk.',
  ),
]
