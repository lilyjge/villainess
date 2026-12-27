// A held horizontal surface can accelerate its load only through contact.
// Static contact lasts while the necessary reaction fits both the friction
// cone and the footprint. Once that fails the unconstrained solver takes
// over at the previous pose and velocity, including any remaining contact.
import { assembly, type Pieces } from './cargo.ts'
import { carriedBox, held, itemVolume, overlaps, resting, spaceFree, top } from './geometry.ts'
import { fitsOn, loadAbove, stack, supports, underPressure } from './loads.ts'
import type { Previous } from './surfaces.ts'
import {
  hz,
  type Box,
  type Change,
  type Emit,
  type Event,
  type Item,
  type State,
  type XYZ,
} from './types.ts'

const still = { x: 0, y: 0, z: 0 }
const rate = (a: XYZ, b: XYZ) => ({ x: (b.x - a.x) * hz, y: (b.y - a.y) * hz, z: (b.z - a.z) * hz })

export function balance(
  contact: Box,
  round: boolean,
  center: XYZ,
  friction: number,
  acceleration: XYZ,
) {
  const normal = 9.81 + acceleration.y
  if (normal <= 0) return 'lift'
  if (Math.hypot(acceleration.x, acceleration.z) > friction * normal + 1e-8) return 'slide'
  // The resultant normal pressure must act within the bottom face.
  // Project the combined centre of mass along effective gravity.
  const height = center.y - contact.y
  const x = center.x - contact.x - (height * acceleration.x) / normal
  const z = center.z - contact.z - (height * acceleration.z) / normal
  const inside = round
    ? Math.hypot(x, z) <= contact.width / 2 + 1e-8
    : Math.abs(x) <= contact.width / 2 + 1e-8 && Math.abs(z) <= contact.depth / 2 + 1e-8
  if (!inside) return 'tip'
}

function centroid(group: Set<Item>, pieces: Pieces) {
  let x = 0,
    y = 0,
    z = 0,
    mass = 0
  for (const item of group) {
    const b = pieces.get(item)!
    x += b.x * item.kg
    y += (b.y + b.height * 0.5) * item.kg
    z += b.z * item.kg
    mass += item.kg
  }
  return { x: x / mass, y: y / mass, z: z / mass }
}

function separate(root: Item, item: Item, at: XYZ, velocity: XYZ): Change {
  const from = item.location
  const to = { at }
  item.location = to
  item.momentum = { velocity: { ...velocity }, angular: { ...still }, quiet: 0 }
  return { kind: 'transfer', item: item.id, via: root.id, release: 'slip', from, to }
}

// A hand constrains only the base. A brief external blow can set a
// supported piece and its descendants free without opening the fingers.
export function loadedPiece(s: State, item: Item) {
  const l = item.location
  if (s.loadDynamics !== 'impacts' || !('owner' in l) || !l.loadOffset) return
  const carrier = s.people.find((p) => p.id === l.owner)!
  const root = held(s, carrier, l.hand)!
  const base = carriedBox(s, root)
  if (!base) return
  const pieces = assembly(s, root, base)
  const tree = stack(pieces, new Set([root]))
  if (!tree) throw Error('Unsupported load')
  return { carrier, root, pieces, group: loadAbove(tree, item) }
}
type Load = NonNullable<ReturnType<typeof loadedPiece>>

export function loosen(
  load: Load,
  emit: Emit,
  previous?: Previous,
  prior?: ReadonlyMap<Item, XYZ>,
) {
  const { carrier, root, group, pieces } = load
  // A pad acts at the current pose. For a new rigid solve, rewind to
  // the start of this tick, with the velocity at the preceding tick.
  const velocity = (prior ? prior.get(root) : root.supportVelocity) ?? still
  for (const child of group) {
    const b = pieces.get(child)!
    const before = previous?.get(child)?.[0].at
    const at = before
      ? { x: before.x, y: before.y - b.height * 0.5, z: before.z }
      : { x: b.x, y: b.y, z: b.z }
    emit(carrier, separate(root, child, at, velocity))
  }
  if (pieces.size === group.size + 1) delete root.supportVelocity
}

export function releaseUnstable(s: State, events: Event[], previous?: Previous) {
  for (const root of s.items) {
    const loc = root.location,
      prior = root.supportVelocity ?? still
    delete root.supportVelocity
    if (!root.bearingKg || !('owner' in loc) || loc.loadOffset) continue
    const base = carriedBox(s, root)
    const before = previous?.get(root)?.[0]
    if (!base || !before) continue
    const pieces = assembly(s, root, base)
    if (pieces.size === 1) continue
    const motion = rate(before.at, { x: base.x, y: base.y + base.height * 0.5, z: base.z })
    const acceleration = rate(prior, motion)
    const tree = stack(pieces, new Set([root]))
    if (!tree) throw Error('Unsupported load')
    // Release from the top down. A loose object no longer supplies the
    // weight of a higher layer to the static balance calculation below.
    const remaining = new Set(pieces.keys())
    const layers = [...tree.base].sort(([a], [b]) => pieces.get(b)!.y - pieces.get(a)!.y)
    for (const [item, parent] of layers) {
      const group = loadAbove(tree, item)
      for (const child of group) if (!remaining.has(child)) group.delete(child)
      const friction = Math.min(parent.friction ?? 0.45, item.friction ?? 0.45)
      const lost = balance(
        pieces.get(item)!,
        item.shape === 'cylinder',
        centroid(group, pieces),
        friction,
        acceleration,
      )
      if (!lost) continue
      for (const child of group) {
        remaining.delete(child)
        const b = pieces.get(child)!
        const at = { x: b.x - motion.x / hz, y: b.y - motion.y / hz, z: b.z - motion.z / hz }
        events.push({ tick: s.tick, actor: loc.owner, ...separate(root, child, at, prior) })
      }
    }
    if (remaining.size > 1) root.supportVelocity = motion
  }
}

// Static friction can hold again in a *new* position. Require a sleeping
// piece with a flat bottom, and rebuild the support links from contact.
// An overhanging or tipped load remains an unconstrained rigid body.
export function settle(s: State, events: Event[], item: Item) {
  const from = item.location,
    box = resting(item)
  if (!box || !('at' in from) || !item.momentum || s.people.some((p) => p.active?.slide)) return
  const q = item.rotation
  if (q && Math.hypot(q.x, q.z) > 0.001) return
  for (const parent of s.items) {
    if (!parent.bearingKg || parent === item || parent.momentum) continue
    const base = itemVolume(s, parent)
    if (!base || Math.abs(top(base) - box.y) > 0.0005) continue
    const proposed = { ...box, y: top(base) }
    if (!fitsOn(base, proposed)) continue
    const loc = parent.location
    if ('at' in loc) {
      const tree = supports(s, { item, box: proposed })
      if (
        !tree ||
        tree.base.get(item) !== parent ||
        underPressure(s, tree, item) ||
        !spaceFree(s, proposed, item)
      )
        continue
      item.location = { at: { ...from.at, y: proposed.y } }
    } else {
      const p = s.people.find((p) => p.id === loc.owner)!
      const root = held(s, p, loc.hand)!
      const rootBox = carriedBox(s, root)
      if (
        !rootBox ||
        p.motion > 0.01 ||
        Math.abs(p.turn) > 0.01 ||
        (p.active && p.active.command.action !== 'wait')
      )
        continue
      const pieces = assembly(s, root, rootBox)
      if ([...pieces.values()].some((b) => overlaps(proposed, b))) continue
      pieces.set(item, proposed)
      const tree = stack(pieces, new Set([root]))
      if (
        !tree ||
        tree.mass.get(root)! > p.lift ||
        !spaceFree(s, proposed, item, new Set(pieces.keys()), p)
      )
        continue
      const to = {
        owner: p.id,
        hand: loc.hand,
        loadOffset: {
          x: proposed.x - rootBox.x,
          y: proposed.y - rootBox.y,
          z: proposed.z - rootBox.z,
        },
      }
      item.location = to
      events.push({
        kind: 'transfer',
        actor: p.id,
        tick: s.tick,
        item: item.id,
        from,
        to,
        via: root.id,
      })
    }
    delete item.momentum
    return
  }
}
