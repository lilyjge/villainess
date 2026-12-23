import type { Context, Feeling } from './evidence.ts'
import type { Selection } from './attention.ts'

// The action vocabulary never depends on what else happens to be in the room.
// Aim anywhere on an attached frame. No detector produces a target list.
export const actions: readonly string[] = [
  'walk',
  'turn',
  'look',
  'point',
  'bow',
  'speak',
  'wait',
  'reach',
  'place',
  'open',
  'close',
  'offer',
  'accept',
]

export function describeTouch(c: Feeling) {
  const amount = c.strength < 0.4 ? 'light' : c.strength < 0.7 ? 'firm' : 'strong'
  const force = {
    down: 'weight',
    outward: 'outward pull',
    inward: 'inward pull',
    against: 'pressure',
  }[c.direction]
  return {
    tick: c.tick,
    sense: c.sense,
    text:
      c.strength === 0
        ? 'The pressure on my ' + c.site + ' eased.'
        : 'I feel ' + amount + ' ' + force + ' on my ' + c.site + '.',
  }
}

export const structuredTouch = (c: Feeling) => ({ ...c })

export function encode(
  selection: Selection,
  context: Context,
  touch: (c: Feeling) => Feeling | ReturnType<typeof describeTouch> = describeTouch,
) {
  const { tick, triggers, self, images, sensations } = selection
  return structuredClone({
    tick,
    triggers,
    self,
    personal: {
      goal: context.goal,
      places: context.places,
      memories: context.memories
        .filter((m) => m.tick <= tick)
        .slice(-4)
        .map(({ kind, tick, source, text, uncertainty }) => ({
          kind,
          tick,
          source,
          text,
          uncertainty,
        })),
    },
    actions,
    targets: images.map((i) => ({ frame: i.frame, coordinates: 'uv from top left' })),
    images: images.map((i) => ({ ...i, mime: 'image/png' })),
    sensations: sensations.map((c) => (c.sense === 'touch' ? touch(c) : c)),
  })
}
