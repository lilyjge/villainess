import assert from 'node:assert/strict'
import { saveView } from './worker.mjs'

export async function hearingChecks(page) {
  const result = await page.evaluate(async () => {
    const { conversation, listeners, speakingProfiles } = await import('/src/content/voices.ts')
    const { testimony } = await import('/src/perception/evidence.ts')
    function listen(words) {
      const r = start(listeners, { profiles: speakingProfiles })
      const steps = structuredClone(conversation)
      steps[0].voice = { ...steps[0].voice, text: words }
      r.channel('speaker').context.goal = 'Unspoken motive'
      r.capture()
      r.world.enqueue('speaker', ...steps)
      r.advance(130)
      const closed = Object.fromEntries(['near', 'across', 'far'].map((id) => [id, record(r, id)]))
      r.advance(140)
      const heard = r.signals.find(
        ({ seat, observed: e }) => seat === 0 && e.sense === 'hearing' && e.words,
      )
      if (!heard) throw Error('no audible testimony after opening')
      const listener = r.channel('across')
      listener.context.memories.push(testimony(heard.observed, 0.37))
      listener.inspect = true
      r.advance(160)
      const t = record(r, 'across')
      if (
        JSON.stringify(t.inputs).includes('Unspoken motive') ||
        JSON.stringify(t.inputs).includes('contralto')
      )
        throw Error('voice recognition exposed another character')
      const claim = t.inputs.find((i) => i.personal.memories.length)?.personal.memories[0]
      const phrases = {}
      for (const id of ['near', 'across', 'far']) {
        const cues = r
          .channel(id)
          .stream.flatMap((s) => s.observations)
          .filter((e) => e.sense === 'hearing' && e.sound === 'voice')
        phrases[id] = r.world.events
          .filter((e) => e.kind === 'voice')
          .map(({ tick }) => {
            const cue = cues.find((c) => c.tick === tick)
            return !cue ? 'silence' : cue.speaker ? 'recognized' : cue.words ? 'words' : 'voice'
          })
      }
      const shots = [50, 280].map(
        (tick) =>
          listener.stream
            .flatMap((s) => s.observations)
            .find((e) => e.tick === tick && e.sense === 'sight').png,
      )
      return { closed, claim, phrases, shots }
    }
    const a = listen('The bell has rung.'),
      b = listen('The bell is silent.')
    const differences = {}
    for (const id of ['near', 'across', 'far'])
      differences[id] = await compare(a.closed[id], b.closed[id])
    return { differences, shots: a.shots, phrases: a.phrases, claim: a.claim }
  })
  for (const [i, image] of result.shots.entries())
    await saveView('door-' + ['closed', 'open'][i], image)
  delete result.shots
  assert.deepEqual(result.phrases, {
    near: ['recognized', 'words', 'recognized', 'words'],
    across: ['voice', 'silence', 'recognized', 'voice'],
    far: ['silence', 'silence', 'words', 'voice'],
  })
  assert.deepEqual(result.claim, {
    kind: 'testimony',
    source: 'my neighbour',
    text: 'The bell has rung.',
    tick: 266,
    uncertainty: 0.37,
  })
  for (const id of ['across', 'far']) {
    const d = result.differences[id]
    assert(d.identical && d.sameStream && d.changed.every((n) => n === 0), JSON.stringify(d))
  }
  const nearby = result.differences.near
  assert(!nearby.identical && nearby.changed.every((n) => n === 0))
  console.log('Listeners before and after opening', result.phrases)
  return result
}
