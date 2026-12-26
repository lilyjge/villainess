import type { Sample } from './perception/attention.ts'
import type { Trial } from './content/recordings.ts'
import type { State } from './world/types.ts'
import { World } from './world/world.ts'
import { Run, type Archive, type Moment, type Witness } from './perception/run.ts'
import type { Vision } from './perception/sensors.ts'
import { encode } from './perception/adapter.ts'

export function begin(
  trial: Trial,
  vision: Vision,
  prepare: (s: State) => void,
  onSample?: (seat: number, sample: Sample) => void,
) {
  const world = new World(trial.setup)
  if (!world.state.people.length) throw new Error('The viewer needs at least one observer')
  prepare(world.state)
  const run = new Run(world, vision, { profiles: trial.profiles, onSample })
  run.capture()
  for (const { seat, steps, voice } of trial.inputs ?? []) {
    const id = world.state.people[seat].id
    if (steps.length && !world.enqueue(id, ...steps)) throw new Error('Invalid recorded step')
    if (voice && !world.say(id, voice)) throw new Error('Invalid recorded speech')
  }
  return run
}

// The inspector joins a private decision to the world as it looked at the
// chosen image, including a gesture remembered from before the decision.
export function decisions(moments: Moment[], seat: number) {
  return moments.flatMap((m) => m.witnesses.filter((w) => w.seat === seat))
}
export function inspect(moments: Moment[], witness: Witness, index: number) {
  const packet = encode(witness.selected, witness.personal)
  const image = packet.images[index]
  const moment = moments.find((m) => m.state.tick === image?.tick)
  if (!moment) throw new Error('Recording is missing an image or its world frame')
  return { packet, image, state: moment.state }
}

export function loadArchive(json: string): Archive {
  const tape: Archive = JSON.parse(json)
  if (!tape?.moments?.length || !Array.isArray(tape.signals) || !Array.isArray(tape.effects))
    throw new Error('Expected a palace recording')
  const first = tape.moments[0].state
  new World({ state: first, events: [] })
  if (!first.people.length) throw new Error('No observer')
  for (const { state, witnesses } of tape.moments) {
    if (
      !Number.isSafeInteger(state.tick) ||
      (['people', 'panels', 'tables', 'cases', 'items'] as const).some(
        (key) => state[key].length !== first[key].length,
      )
    )
      throw new Error('Inconsistent room')
    for (const w of witnesses) {
      if (!state.people[w.seat] || w.selected.tick !== state.tick || !w.selected.images.length)
        throw new Error('Inconsistent witness')
      for (const [i, picture] of w.selected.images.entries()) {
        if (!picture.png.startsWith('data:image/png;base64,'))
          throw new Error('Expected embedded PNG')
        inspect(tape.moments, w, i)
      }
    }
  }
  if (first.people.some((_, seat) => !decisions(tape.moments, seat).length))
    throw new Error('Missing initial view')
  return tape
}
