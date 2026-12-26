// A listener can follow one of several voices. There is no dialogue
// transcript here. Stream keys link audible units locally, not names.
export type Channel = { stream: string; level: number; bearing: number }
export type Ear = {
  focus?: { stream: string; until: number }
  evidence: { stream: string; audible: number; masked: number }[]
}

const continuity = 21
export function validEar(ear: Ear, tick: number, voice: (id: string) => boolean) {
  return (
    !!ear &&
    Array.isArray(ear.evidence) &&
    ear.evidence.every(
      (e) =>
        e &&
        voice(e.stream) &&
        Number.isSafeInteger(e.audible) &&
        e.audible >= 1 &&
        e.audible <= tick &&
        Number.isSafeInteger(e.masked) &&
        e.masked >= 0 &&
        e.masked <= e.audible,
    ) &&
    new Set(ear.evidence.map((e) => e.stream)).size === ear.evidence.length &&
    (ear.focus === undefined ||
      (!!ear.focus &&
        voice(ear.focus.stream) &&
        Number.isSafeInteger(ear.focus.until) &&
        ear.focus.until >= tick &&
        ear.focus.until <= tick + continuity))
  )
}

export function integrate(ear: Ear, tick: number, voices: Channel[]) {
  if (ear.focus && tick > ear.focus.until) delete ear.focus
  const rank = voices.map(
    (v) => v.level + 3 * Math.cos(v.bearing) + (v.stream === ear.focus?.stream ? 2.5 : 0),
  )
  for (const [i, voice] of voices.entries()) {
    if (voice.level < 34) continue
    // Sources on different sides are easier to separate. A modest
    // advantage is required even then. Equal scores never use seat order.
    const clear = voices.every((other, j) => {
      if (i === j) return true
      const spatial = 3.5 * Math.abs(Math.sin((voice.bearing - other.bearing) / 2))
      return rank[i] + spatial - rank[j] >= 4
    })
    let effort = ear.evidence.find((e) => e.stream === voice.stream)
    if (!effort) {
      effort = { stream: voice.stream, audible: 0, masked: 0 }
      ear.evidence.push(effort)
    }
    effort.audible++
    if (!clear) effort.masked++
    else ear.focus = { stream: voice.stream, until: tick + continuity }
  }
}

// Resolve a word only after its last sound. A brief interruption may
// leave it recognizable. A glance at the end can't rescue a masked word.
export function endUnit(ear: Ear, stream: string) {
  const i = ear.evidence.findIndex((e) => e.stream === stream)
  if (i < 0) return false
  const [unit] = ear.evidence.splice(i, 1)
  return 2 * unit.masked >= unit.audible
}
