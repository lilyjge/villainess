import { skinDigit } from './hand.ts'
import { hz, type Heat } from './schema.ts'
import type { PhysicalWorld } from './world.ts'

// One finite surface patch per segment, with the same illustrative 1 or
// 10 cm² areas as touch. No core, perfusion, air cooling or tissue damage.
// Each equipped object is one reservoir, including any compound pieces.
export class Thermal {
  private readonly index = new Map<number, number>()
  private readonly cells: Heat[] = []

  constructor(w: PhysicalWorld, saved?: number[]) {
    const add = (id: number, heat: Heat) => {
      if (
        !heat ||
        !Number.isFinite(heat.degrees) ||
        heat.degrees < -273.15 ||
        !Number.isFinite(heat.capacity) ||
        heat.capacity <= 0 ||
        !Number.isFinite(heat.conductance) ||
        heat.conductance < 0
      )
        throw Error('Invalid thermal reservoir')
      this.index.set(id, this.cells.length)
      this.cells.push({ ...heat })
    }
    w.names.forEach((name, id) => {
      const part = /^p(\d+)_(.+)$/.exec(name)
      if (!part) return
      const area = (skinDigit.test(part[2]) ? 1 : 10) * w.rigs[+part[1]].scale ** 2
      add(id, { degrees: 32, capacity: 2 * area, conductance: 1.2 * area })
    })
    w.fixture.objects?.forEach((o, i) => {
      if (o.heat !== undefined) add(w.body('loose' + i), o.heat)
    })
    if (saved === undefined) return
    const initial = this.save()
    const min = Math.min(...initial),
      max = Math.max(...initial)
    if (
      !Array.isArray(saved) ||
      saved.length !== initial.length ||
      !initial.every((_, i) => Number.isFinite(saved[i]) && saved[i] >= min && saved[i] <= max)
    )
      throw Error('Incompatible thermal history')
    this.cells.forEach((cell, i) => (cell.degrees = saved[i]))
  }

  save() {
    return this.cells.map((cell) => cell.degrees)
  }

  degrees(body: number) {
    const i = this.index.get(body)
    return i === undefined ? undefined : this.cells[i].degrees
  }

  exchange(w: PhysicalWorld) {
    // Treat a positive solved normal load at the end of the tick as
    // contact for the tick. Multiple points on a pair share its patch.
    const ids = w.model.geom_bodyid,
      count = this.cells.length
    const active = new Set<number>()
    for (const c of w.contacts) {
      if (!(c.force > 0)) continue
      const a = this.index.get(ids[c.a]),
        b = this.index.get(ids[c.b])
      if (a === undefined || b === undefined || a === b) continue
      active.add(Math.min(a, b) * count + Math.max(a, b))
    }
    // Backward Euler per pair. Equal and opposite joules flow through
    // both surface resistances in series. Reverse the second half step
    // to reduce ordering bias when several patches share a warm object.
    const pairs = [...active].sort((a, b) => a - b)
    const transfer = (key: number) => {
      const a = this.cells[Math.floor(key / count)],
        b = this.cells[key % count]
      if (!a.conductance || !b.conductance || a.degrees === b.degrees) return
      // Scale the reciprocal terms together so tiny capacities and very
      // conductive surfaces cannot overflow the heat or temperature steps.
      const scale = Math.min(a.capacity, b.capacity, a.conductance, b.conductance)
      const x = scale / a.capacity,
        y = scale / b.capacity
      const resistance = scale / a.conductance + scale / b.conductance
      const step = (b.degrees - a.degrees) / (x + y + 2 * hz * resistance)
      a.degrees += step * x
      b.degrees -= step * y
    }
    pairs.forEach(transfer)
    pairs.reverse().forEach(transfer)
  }
}
