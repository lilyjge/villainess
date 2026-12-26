// Display-only attribution. The camera and the decision controller never
// receive spectator labels or the other residents' sources.
import type { Person } from '../content/setting.ts'
import type { Tape } from './tape.ts'

type Session = {
  tape?: Pick<Tape, 'local' | 'usage'>
  recording?: boolean
  preset?: boolean
  guided?: boolean
  demonstrating?: boolean
}
const automatic =
  'Gaze shifts, avoidance and balance can happen automatically. The simulator resolves contact.'
const localGoal = 'The goal text is inactive here.'
export function originOf(resident: Person, session: Session) {
  const { tape, recording, preset, guided, demonstrating } = session
  const source = (name: string, basis: string, goal = false) => ({ name, basis, goal })
  if (tape) {
    if (tape.local)
      return source(
        'Local recording',
        'A local recording can include operator input and automatic movement. ' + localGoal,
      )
    if (tape.usage.model === 'recorded')
      return source(
        'Rehearsal rules',
        'A local controller chooses stops and looks toward sounds. ' + localGoal,
      )
    if (resident.routine)
      return source(
        'Local rules',
        'This role uses a local route and hearing rules even when others use a model. ' + localGoal,
      )
    if (!tape.usage.model)
      return source('Awaiting a decision', 'This session has no reported decision source yet.')
    return source(
      recording ? 'Model role' : 'Model recording',
      tape.usage.model +
        ' uses this person’s private goal, sensory evidence and memory to choose words and actions. ' +
        automatic,
      true,
    )
  }
  if (guided)
    return source(
      demonstrating ? 'Your demonstration' : 'Your controls',
      'You choose the actions. ' + automatic,
    )
  if (preset)
    return source(
      'Scripted example',
      ('delivery' in resident && resident.delivery
        ? 'The pickup, route and placement are preset. '
        : 'The route comes from a list of stops. ') +
        'Lines are prewritten. ' +
        localGoal,
    )
  if (resident.lesson)
    return source(
      'Demonstration and rules',
      'The example supplies ordered steps. Targets must be seen again. Local routines take over afterward. ' +
        localGoal,
    )
  return source(
    'Local rules',
    'Preferences, recent stops and sensory cues guide a local routine. Any spoken lines come from the cast settings. ' +
      localGoal,
  )
}
