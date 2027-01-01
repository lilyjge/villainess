import { crossing, type Study } from './physical.ts'

// Reuse the measured palace openings, desk, starting pose and opposing
// grip from the original crossing. No route or object is known to the body.
export const passageClock = { interrupt: 204, stop: 325, resume: 400, finish: 710 }
type Trial = 'gate' | 'west' | 'blocked' | 'interrupt' | 'fall'

function passage(trial: Trial, title: string, note: string): Study {
  const s = crossing(trial === 'west', trial === 'blocked')
  s.fixture.name = 'Passage · ' + title
  s.note = note
  const { interrupt, stop, resume, finish } = passageClock
  s.duration = finish
  for (const p of s.fixture.people) {
    p.fingers = true
    p.eyes = true
    p.balance = 'delayed'
    p.senseDelay = 1
  }
  if (trial === 'west') {
    const block = s.fixture.objects![0]
    delete block.shape
    block.size = [0.042, 0.086, 0.051]
    block.kg = 0.19
    block.color = 0x9c5934
  }
  // Give both strides time to land. Physics, grip and sensing continue
  // during the 75-tick gap, even when the first stride was interrupted.
  const [first, second] = s.commands.filter((c) => c.kind === 'step')
  first.duration = stop - first.at
  second.at = resume
  second.duration = 230
  if (trial === 'interrupt')
    s.commands.push({
      actor: 0,
      at: interrupt,
      kind: 'off',
      system: 'stride',
      duration: stop - interrupt,
    })
  if (trial === 'fall')
    s.commands.push({ actor: 0, at: stop + 22, kind: 'off', system: 'motors', duration: 84 })
  return s
}

export const passageStudies: Study[] = [
  passage(
    'gate',
    'Moon gate',
    'Lift a 140 g cylinder, pause for 1.25 seconds and continue backwards through the gate.',
  ),
  passage(
    'west',
    'West doorway',
    'Use the same grip and footwork to carry a 190 g rectangular block through a second doorway.',
  ),
  passage(
    'blocked',
    'Lattice screen',
    'Repeat the moon gate walk with a screen across the opening. Watch the first contact and the load.',
  ),
  passage(
    'interrupt',
    'Interrupted stride',
    'Suspend stepping at tick 204. Grip and balance stay on. The second walk starts at tick 400.',
  ),
  passage(
    'fall',
    'Loss of power',
    'Cut all drives for 1.4 seconds during the pause. Watch the hand, the cylinder and the knees as power returns.',
  ),
]
