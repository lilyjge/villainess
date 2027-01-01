import { skinDigit } from '../physical/hand.ts'
import { sides, type Side } from '../physical/schema.ts'
import type { Personal } from '../physical/senses.ts'
import type { Request } from '../physical/skills.ts'
import { lift, type Study } from './physical.ts'

const release = (side: Side): Request => ({
  kind: 'grip',
  side,
  strength: 0,
  duration: 150,
  fade: 4,
})

// The threshold is an operator preference. The caller decides whether
// to issue the request, just like any other grip command.
export function releaseForHeat(person: Personal, limitC = 40): Request | undefined {
  for (const side of sides) {
    const hot = person.body?.touch.some(
      (t) =>
        t.newtons > 0 &&
        skinDigit.test(t.segment) &&
        t.segment.endsWith('_' + side) &&
        t.skinC !== undefined &&
        t.skinC >= limitC,
    )
    if (hot) return release(side)
  }
}

// Compare two surface conductances on otherwise identical loose loads.
// Release times are recorded from the first delivered recommendation at
// 720 Hz. Replaying a study keeps its commands even if the setup changes.
function temperature(
  shape: 'block' | 'cylinder',
  surface: 'Conductive' | 'Insulated',
  releaseAt?: number,
): Study {
  const mass = shape === 'block' ? 0.19 : 0.14
  const s = lift('cylinder', mass, 0.74)
  const item = s.fixture.objects![0]
  if (shape === 'block') {
    delete item.shape
    item.size = [0.051, 0.086, 0.042]
  }
  item.heat = {
    degrees: 56,
    capacity: mass * 200,
    conductance: surface === 'Conductive' ? 1.2 : 0.025,
  }
  s.fixture.people[0] = {
    ...s.fixture.people[0],
    fingers: true,
    eyes: true,
    balance: 'delayed',
    senseDelay: 2,
  }
  s.duration = 320
  s.camera = { eye: [-0.64, 1.4, 1.15], target: [-0.167, 1.11, 0.39], aspect: 1.27 }
  s.fixture.name = 'Heat · ' + surface + ' ' + shape
  s.note = releaseAt
    ? `The load starts at 56 °C. A fingertip reports 40 °C after two ticks of delay. Replay the release recorded at tick ${releaseAt}.`
    : 'The same load starts at 56 °C. The insulating surface slows heat transfer and the hand keeps its grip.'
  if (releaseAt) s.commands.push({ actor: 0, at: releaseAt, ...release('R') })
  return s
}

export const temperatureStudies: Study[] = [
  temperature('cylinder', 'Conductive', 250),
  temperature('cylinder', 'Insulated'),
  temperature('block', 'Conductive', 247),
  temperature('block', 'Insulated'),
]
