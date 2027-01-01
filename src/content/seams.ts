import { lift } from './physical.ts'
import { detailed } from './manipulation.ts'

export function joined(limitN = 2.8, box = false) {
  const s = detailed(
    lift('cylinder', 0.055, 0.82),
    'Seam · ' +
      (box
        ? 'square base'
        : limitN === 35
          ? 'break on landing'
          : limitN > 35
            ? 'reinforced'
            : 'break under load'),
    'Grip the top piece and lift. Inspect the force across the seam as the base leaves the desk.',
  )
  const top = s.fixture.objects![0]
  top.at[1] += 0.033
  s.fixture.objects!.push({
    at: [-0.17, 0.993, 0.39],
    size: [0.05, 0.032, 0.05],
    kg: 0.26,
    shape: box ? undefined : 'cylinder',
    color: 0x955d2e,
  })
  s.fixture.bonds = [{ a: 0, b: 1, limitN }]
  s.commands.find((c) => c.kind === 'grip')!.fade = 48
  const [, low, up] = s.commands.filter((c) => c.kind === 'reach')
  low.wrist[1] += 0.033
  up.at = 205
  up.wrist[1] = 1.33
  s.camera = { eye: [-0.64, 1.4, 1.15], target: [-0.167, 1.11, 0.39], aspect: 1.27 }
  return s
}
export const seamStudies = [joined(), joined(35), joined(180), joined(2.8, true)]
