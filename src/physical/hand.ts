import { sign, type Side, type Vec } from './schema.ts'

// In the hand frame Y points back up the arm, Z runs from little to index.
// Dimensions are in metres at unit stature. Each visible phalanx has its
// own hinge and pad. The thumb is opposed across the palm in the rest pose.
export const digits = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'] as const
export type Digit = (typeof digits)[number]
export const flexion = (name: Digit) => name[0].toLowerCase() + name.slice(1)
export const skinDigit = /^(Thumb|Index|Middle|Ring|Little|Fingers)(Tip|Mid|Ray)?_[LR]$/
export type Hinge = [string, Vec, number, number, number, number, number, number?, number?]
type Segment = (parent: string, child: string, at: Vec, shape: string, ...hinges: Hinge[]) => string
type Box = (at: Vec, half: Vec, kg: number, attr?: string) => string

export function hand(side: Side, bone: Segment, box: Box) {
  const j = (key: string) => key + '_' + side
  return digits
    .map((name, i) => {
      const thumb = name === 'Thumb'
      const axis = flexion(name)
      const dir = thumb ? -sign(side) : sign(side)
      const curl: Vec = [0, 0, -dir]
      const base = [0.037, 0.039, 0.037, 0.032, 0.034][i]
      const tip = [0.032, 0.034, 0.032, 0.028, 0.032][i]
      const z = thumb ? 0.006 : (1.5 - i) * 0.016
      const kg = thumb ? 0.034 : 0.019
      const pad = (length: number, weight: number) =>
        box(
          [0, -length / 2, 0],
          [thumb ? 0.0105 : 0.009, length / 2 - 0.00035, thumb ? 0.011 : 0.0075],
          weight,
          'class="pad"',
        )
      const last = bone(j(name), j(name + 'Tip'), [0, -base, 0], pad(tip, kg * 0.4), [
        j(axis + 'Tip'),
        curl,
        -0.23,
        1.46,
        thumb ? 0.72 : 0.35,
        thumb ? 5 : 2.8,
        thumb ? 0.05 : 0.03,
        0,
        thumb ? 0.00036 : 0.0002,
      ])
      const spread = thumb ? 0.65 : 0.19
      return bone(
        j('Hand'),
        j(name),
        [dir * 0.042, -0.054, z],
        pad(base, kg * 0.6) + last,
        [
          j(axis + 'Spread'),
          [1, 0, 0],
          -spread,
          spread,
          thumb ? 1 : 0.42,
          thumb ? 7 : 4,
          0.078,
          0,
          0.00065,
        ],
        [
          j(axis),
          curl,
          -0.48,
          1.32,
          thumb ? 2 : 0.78,
          thumb ? 14 : 5.8,
          thumb ? 0.23 : 0.092,
          -0.12,
          thumb ? 0.002 : 0.0008,
        ],
      )
    })
    .join('')
}

// A convenience synergy only. A separate joint drive always takes precedence.
export function closeHand(strength: number, pinch = false) {
  if (pinch)
    return {
      index: strength * 0.72 - 0.12,
      indexTip: strength * 0.31,
      thumb: strength * 0.72 - 0.12,
      thumbTip: strength * 0.3,
      thumbSpread: -0.175 * strength,
    }
  const result: Record<string, number> = { thumbSpread: 0 }
  for (const name of digits) {
    const key = flexion(name)
    result[key] = -0.21 + 0.68 * strength
    result[key + 'Tip'] = -0.04 + 0.24 * strength
  }
  return result
}
