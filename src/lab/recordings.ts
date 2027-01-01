// The local review embeds already resolved commands. URL parameters can
// select a recording by key, never supply commands or an integration state.
import type { Study } from '../content/physical.ts'
import { timing } from '../physical/senses.ts'
import { Playback, rates, type Archive, type Vision } from './playback.ts'

export type Example = {
  key: string
  study: string
  name: string
  rate: number
  finish: number
  edits: Archive['edits']
}

export function example(studies: Study[], key: string | null) {
  if (!key || !/^[a-z0-9-]{1,96}$/.test(key)) return
  const node = document.getElementById('recordings')
  const library: Example[] = JSON.parse(node?.textContent || '[]')
  const selected = library.find((e) => e.key === key)
  if (!selected || !rates.includes(selected.rate)) return
  const study = studies.find((s) => s.fixture.name === selected.study)
  if (
    !study ||
    !Number.isSafeInteger(selected.finish) ||
    selected.finish < 1 ||
    selected.finish > 7200
  )
    return
  if (
    !Array.isArray(selected.edits) ||
    selected.edits.length > 1000 ||
    selected.edits.some(
      (e, i) =>
        !Number.isSafeInteger(e.tick) ||
        e.tick < 0 ||
        e.tick > selected.finish ||
        (i > 0 && selected.edits[i - 1].tick > e.tick),
    )
  )
    return
  return { selected, study }
}

// Rebuild a long walk in short batches. All ticks, contacts and queues
// run. As in seek(), only the exposures needed at the destination render.
export async function startExample(study: Study, selected: Example, vision: Vision, tick: number) {
  const play = new Playback(study, { rate: selected.rate }, vision, selected.edits)
  const wait = document.querySelector<HTMLDialogElement>('#preparing')!
  const progress = wait.querySelector('progress')!
  const display = wait.querySelector('output')!
  try {
    if (!Number.isSafeInteger(tick) || tick <= 0 || tick > selected.finish) return play
    if (tick < 500) {
      play.seek(tick)
      return play
    }
    progress.max = tick
    wait.showModal()
    const paintFrom = Math.max(0, tick - timing.eye.period - timing.eye.delay)
    while (play.w.tick < tick) {
      progress.value = play.w.tick
      display.textContent = 'Tick ' + play.w.tick + ' of ' + tick
      await new Promise<void>((r) => requestAnimationFrame(() => r()))
      if (!wait.open) {
        play.seek(0)
        return play
      }
      const start = performance.now()
      do {
        play.advance(Math.min(8, tick - play.w.tick), paintFrom)
      } while (play.w.tick < tick && performance.now() - start < 75)
    }
    return play
  } catch (error) {
    play.free()
    throw error
  } finally {
    if (wait.open) wait.close()
  }
}
