import { ease, type Point } from '../core/plan.ts'
import { approach, covered, touch } from './contact.ts'
import {
  atGrip,
  clearVolume,
  gripAnchor,
  held,
  overlaps,
  resting,
  spaceFree,
  top,
} from './geometry.ts'
import { supports, underPressure } from './loads.ts'
import {
  contactTick,
  type Body,
  type Emit,
  type Failure,
  type Hand,
  type Item,
  type State,
  type XYZ,
} from './types.ts'

// Local coordinates on a surface, in metres. No author tag, reading
// direction hint, interpretation or copy of the requested sentence.
export type Glyph = Point & { char: string; size: number; yaw: number; color: number }
export type Lettering = {
  action: 'write'
  at: XYZ
  hand: Hand
  text: string
  size: number
  lineYaw?: number // maintain direction when resuming a stroke
}
export type Writing = { yaw: number; done: number; surface?: { item: string; at: XYZ } }
export const glyphTicks = 46
const limit = 160
const color = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xffffff
const validSize = (n: number) => Number.isFinite(n) && n >= 0.012 && n <= 0.052
const alphabet = /^[\p{L}\p{N}\p{P}\p{S}]$/u
const fits = (item: Item, g: Glyph) => {
  const extent = 0.5 * g.size * (Math.abs(Math.cos(g.yaw)) + Math.abs(Math.sin(g.yaw)))
  return (
    Math.abs(g.x) + extent <= item.width / 2 + 1e-6 &&
    Math.abs(g.z) + extent <= item.depth / 2 + 1e-6
  )
}
export function validMedium(i: Item) {
  const ink = i.pigment
  if (
    ink !== undefined &&
    (!ink || !color(ink.color) || !Number.isSafeInteger(ink.units) || ink.units < 0)
  )
    return false
  return (
    i.marks === undefined ||
    (Array.isArray(i.marks) &&
      i.marks.length <= limit &&
      i.marks.every(
        (g) =>
          g &&
          typeof g.char === 'string' &&
          alphabet.test(g.char) &&
          color(g.color) &&
          validSize(g.size) &&
          [g.x, g.z, g.yaw].every(Number.isFinite) &&
          fits(i, g),
      ))
  )
}
export function validLine(c: Pick<Lettering, 'text' | 'size' | 'lineYaw'>) {
  return (
    typeof c.text === 'string' &&
    !!c.text.trim() &&
    c.text.trim() === c.text &&
    [...c.text].length <= 16 &&
    [...c.text].every((ch) => ch === ' ' || alphabet.test(ch)) &&
    validSize(c.size) &&
    (c.lineYaw === undefined || Number.isFinite(c.lineYaw))
  )
}

// The writer aims at the middle of a short line. The writing direction
// comes from their own stance. Remainders stay at their original points.
function offset(at: XYZ, yaw: number, right: number, forward = 0): XYZ {
  return {
    x: at.x - Math.cos(yaw) * right + Math.sin(yaw) * forward,
    y: at.y,
    z: at.z + Math.sin(yaw) * right + Math.cos(yaw) * forward,
  }
}
export function unfinished(c: Lettering, w: Writing): Lettering | undefined {
  const letters = [...c.text]
  let start = w.done
  while (letters[start] === ' ') start++
  if (start >= letters.length) return
  return {
    ...c,
    at: offset(c.at, w.yaw, (c.size * start) / 2),
    lineYaw: w.yaw,
    text: letters.slice(start).join(''),
  }
}
export function startWriting(p: Body, c: Lettering) {
  const a = p.active!
  a.writing = { yaw: c.lineYaw ?? p.yaw, done: 0 }
  a.handEnd = contactTick + [...c.text].length * glyphTicks + 44
}

export function validWriting(p: Body, now: number) {
  const a = p.active
  if (!a || a.command.action !== 'write') return a?.writing === undefined
  const w = a.writing,
    c = a.command
  if (!w || !validLine(c) || !Number.isFinite(w.yaw) || w.yaw !== (c.lineYaw ?? p.yaw)) return false
  const age = now - a.start,
    count = [...c.text].length
  if (
    !Number.isSafeInteger(age) ||
    age < 1 ||
    a.handEnd !== contactTick + count * glyphTicks + 44 ||
    age >= a.handEnd ||
    a.committed !== age >= contactTick ||
    a.committed !== !!w.surface ||
    w.done !== Math.min(count, Math.max(0, Math.floor((age - contactTick) / glyphTicks)))
  )
    return false
  return (
    !w.surface ||
    (!!w.surface.item &&
      typeof w.surface.item === 'string' &&
      !!w.surface.at &&
      [w.surface.at.x, w.surface.at.y, w.surface.at.z].every(Number.isFinite))
  )
}

function surfaceAt(s: State, at: XYZ) {
  for (const item of s.items) {
    const b = resting(item)
    if (
      !b ||
      !item.marks ||
      Math.abs(at.y - top(b)) > 0.001 ||
      Math.abs(at.x - b.x) > b.width / 2 ||
      Math.abs(at.z - b.z) > b.depth / 2
    )
      continue
    return { item, b }
  }
}

// The hand moves continuously. Pigment transfers one completed character
// at a time. Test the current support, the path to the grip and clearance
// over the whole letter, including the tool. No remote surface tracking.
export function write(s: State, p: Body, c: Lettering, emit: Emit): Failure | null {
  const a = p.active!,
    w = a.writing!,
    load = held(s, p, c.hand)
  const chars = [...c.text]
  if (w.done >= chars.length) return null
  const t = s.tick - a.start - contactTick - w.done * glyphTicks
  const index = w.done - (chars.length - 1) / 2
  const anchor = offset(c.at, w.yaw, index * c.size)
  const phase = Math.max(0, t / glyphTicks)
  const wave = Math.sin(phase * Math.PI)
  const sweep = wave * 0.22
  const tip = offset(
    anchor,
    w.yaw,
    c.size * (sweep * Math.sin(phase * 5 * Math.PI) - (w.done ? 1 - ease(phase * 5) : 0)),
    c.size * sweep * Math.sin(phase * 8 * Math.PI),
  )
  const grip = load ? gripAnchor(load) : { x: 0, y: 0, z: 0 }
  a.contactAt = { x: tip.x + grip.x, y: tip.y + grip.y, z: tip.z + grip.z }
  if (t < 0) return null
  if (!load) return 'empty hand'
  const failure = approach(s, p, { hand: c.hand, at: a.contactAt })
  if (failure) return failure
  const hit = surfaceAt(s, anchor)
  if (!hit) return 'miss'
  const { item, b } = hit
  if (!w.surface) w.surface = { item: item.id, at: { x: b.x, y: b.y, z: b.z } }
  const { at } = w.surface
  if (w.surface.item !== item.id || at.x !== b.x || at.y !== b.y || at.z !== b.z) return 'miss'
  const ink = load.pigment
  const char = chars[w.done]
  if (!ink || ink.units <= 0 || item.marks!.length >= limit) return 'miss'
  const glyph = {
    x: anchor.x - b.x,
    z: anchor.z - b.z,
    size: c.size,
    yaw: w.yaw,
    color: ink.color,
    char,
  }
  const extent = c.size * (Math.abs(Math.cos(w.yaw)) + Math.abs(Math.sin(w.yaw)))
  const area = { ...anchor, y: top(b), width: extent, depth: extent, height: load.height }
  const tool = { ...tip, y: top(b), width: load.width, depth: load.depth, height: load.height }
  const tree = supports(s)
  if (
    !fits(item, glyph) ||
    !tree ||
    underPressure(s, tree, item) ||
    s.people.some((other) => {
      const act = other.active
      if (
        p === other ||
        !act?.committed ||
        act.command.action !== 'write' ||
        !act.contactAt ||
        act.writing!.done === [...act.command.text].length
      )
        return false
      const rod = held(s, other, act.command.hand)
      return !!rod && overlaps(tool, atGrip(rod, act.contactAt))
    }) ||
    [tool, area].some(
      (part) =>
        covered(s, part, part.depth, part.height) ||
        !clearVolume(s, part) ||
        !spaceFree(s, part, load),
    )
  )
    return 'obstruction'
  a.contactAt.y = top(b) + grip.y
  if (!a.committed) {
    touch(p, c.hand, emit, 0.27)
    a.committed = true
    p.last = 'contact'
    p.revision++
  }
  if (t === glyphTicks) {
    if (char !== ' ') {
      ink.units--
      item.marks!.push(glyph)
      emit(p, { kind: 'mark', item: item.id, glyph, first: w.done === 0 })
      p.revision++
    }
    w.done++
  }
  return null
}
