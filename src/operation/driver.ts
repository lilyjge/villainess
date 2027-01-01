// The comparison harness runs this in an isolated, offline browser page.
// A trial receives a target colour, its coordination option and personal
// packets. The harness grades the resulting motion in another page.
import { detour } from './around.ts'
import { changed, take, type Mode } from './reach.ts'
import { clearPoint, type Picture } from './surface.ts'
import { sight, type Patch } from './vision.ts'
import type { Personal } from '../physical/senses.ts'

export type Options = {
  steady?: boolean
  checkSurface?: boolean
  around?: boolean
  mode: Mode
  revise: boolean
  hue?: number
}
export async function pixels(person: Personal) {
  const frame = person.image
  if (!frame) throw Error('No picture delivered')
  const image = new Image()
  image.src = frame.png
  await image.decode()
  const canvas = new OffscreenCanvas(frame.width, frame.height)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, frame.width, frame.height).data
}
export function operator(options: Options) {
  let selected: Patch | null = null
  let before: Picture | undefined
  const walk = options.around ? detour(options.mode, options.revise, options.steady) : undefined
  return async (person: Personal) => {
    const rgba = await pixels(person)
    const mark = sight(person, rgba, options.hue)
    if (walk) {
      const answer = walk(person, mark)
      if (!options.checkSurface || options.mode !== 'pixel' || !person.image) return answer
      const { width, height } = person.image
      const now = { width, height, rgba }
      if (answer.action === 'grasp') before = now
      if (answer.action === 'place') {
        const target = answer.plan.find(({ input }) => input.kind === 'pixel')?.input
        const uv = before && target?.kind === 'pixel' && clearPoint(before, now, target.uv)
        if (!uv) return { ...answer, action: 'obscured', plan: [] }
        for (const { input } of answer.plan) if (input.kind === 'pixel') input.uv = uv
      }
      return answer
    }
    const update = mark && (!selected || (options.revise && changed(selected, mark)))
    const replace = !!(update && selected)
    if (update) selected = mark
    return { mark, replace, plan: mark && update ? take(options.mode, mark) : [] }
  }
}
