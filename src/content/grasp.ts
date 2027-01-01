import { dexterity, detail } from './manipulation.ts'
import { lift } from './physical.ts'

// Both hands accept the same normalized grip command. Pinch is an
// additional skill on the detailed hand, so exclude it from this pair.
const weights = { cylinder: 0.18, heavy: 2.5, overload: 11 }
export type Shape = 'block' | 'brush' | 'pair' | keyof typeof weights

export function compareHands(shape: Shape, fingers: boolean, close = true) {
  const s =
    shape === 'block' || shape === 'brush' || shape === 'pair'
      ? dexterity(shape === 'block' ? 'pinch' : shape)
      : lift('cylinder', weights[shape], 0.7)
  const names = {
    block: 'Block',
    brush: 'Brush',
    pair: 'Two sticks',
    cylinder: 'Cylinder 180 g',
    heavy: 'Cylinder 2.5 kg',
    overload: 'Cylinder 11 kg',
  }
  s.fixture.name =
    'Grip · ' +
    names[shape] +
    (close ? '' : ' · extended') +
    (fingers ? ' · five digits' : ' · grouped')
  s.note =
    (close
      ? 'Bring the wrist up close to the chest first.'
      : 'Start with the wrist farther forward.') +
    ' Keep the same motion and grip setting across hand models. Compare the first contact and height at tick 276.'
  Object.assign(s.fixture.people[0], detail, { fingers })
  for (const c of s.commands) {
    if (c.kind === 'grip') delete c.pinch
    if (close && c.kind === 'reach' && c.at === 0) c.wrist = [-0.17, 1.29, 0.18]
  }
  return s
}
const pair = (shape: Shape, close = true) => [
  compareHands(shape, false, close),
  compareHands(shape, true, close),
]
export const graspStudies = [
  ...pair('block', false),
  ...pair('block'),
  ...pair('brush'),
  ...pair('pair'),
  ...pair('cylinder'),
  ...pair('heavy'),
  ...pair('overload'),
]
