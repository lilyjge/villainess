import { begin } from '../review.ts'
import { experiment, motion, type Scene } from '../content/experiments.ts'
import type { Eyes } from '../perception/eyes.ts'
import { contactTick, type Body, type Event, type Item } from '../world/types.ts'
import { contains, resting, top } from '../world/geometry.ts'
import { angle, distance, type Point } from '../core/plan.ts'
import { Controller, type Decision, type Mode } from './controller.ts'
import { interruption } from '../content/delivery.ts'

export function side(origin: Point & { yaw: number }, end: Point) {
  const lateral =
    (end.x - origin.x) * Math.cos(origin.yaw) - (end.z - origin.z) * Math.sin(origin.yaw)
  return Math.abs(lateral) < 0.15 ? null : lateral > 0 ? 'left' : 'right'
}

// Post-hoc measures from the simulator audit. No scores feed the actor.
// Distinguish the requested surface, approaching it, contact and possession.
export function outcome(before: Body, after: Body, events: Event[], items: Item[]) {
  const start = events.find((e) => e.kind === 'start')?.command
  const failure = events.find((e) => e.kind === 'fail')?.why
  const hit = start?.action === 'reach' && start.at
  // Compare against the closest resting top centre when more than one
  // item is present. This diagnostic never selects a target for contact.
  const boxes = items.flatMap((i) => resting(i) ?? [])
  const box =
    hit &&
    boxes.sort(
      (a, b) =>
        Math.hypot(distance(hit, a), hit.y - top(a)) - Math.hypot(distance(hit, b), hit.y - top(b)),
    )[0]
  const transfers = events.filter((e) => e.kind === 'transfer')
  const grasped = transfers.some((e) => 'owner' in e.to && e.to.owner === after.id)
  let prior: Point = before
  let walkedMetres = 0
  for (const e of events) {
    if (e.kind !== 'move') continue
    walkedMetres += distance(prior, e.to)
    prior = e.to
  }
  return {
    command: start?.action ?? null,
    failure: failure ?? null,
    gap: events.find((e) => e.kind === 'gap')?.capability ?? null,
    requestedSide: start?.action === 'walk' ? side(before, start.to) : null,
    movedSide: side(before, after),
    walkedMetres,
    yawChange: (angle(after.yaw - before.yaw) * 180) / Math.PI,
    gaze: after.gaze,
    aim:
      hit && box
        ? {
            point: hit,
            errorMm: 1000 * Math.hypot(distance(hit, box), hit.y - top(box)),
            onItem: contains(box, hit, 0.001),
            reachedPoint:
              failure !== 'occupied' && failure !== 'out of reach' && failure !== 'blocked motion',
            contactedItem: failure === 'grip' || grasped,
            grasped,
          }
        : null,
    transfers,
  }
}

export function prepare(eyes: Eyes, scene: Scene, detailed = false, continuous = false) {
  const trial = experiment(scene)
  const id = trial.setup.people[0].id
  let fine = false
  let renderMs = 0
  const run = begin(
    trial,
    (s, p, n) => {
      const start = performance.now()
      const view =
        fine && p.id === id && (continuous || run.channel(id).inspect)
          ? eyes.detailed(s, p, n)
          : eyes.read(s, p, n)
      renderMs += performance.now() - start
      return view
    },
    (s) => eyes.arrange(s),
  )
  const { world } = run
  const actor = new Controller(run, eyes.projections, id)
  const rehearsal =
    scene.task === 'delivery' ? { beforeStep: interruption(scene), pauseOnWords: true } : undefined
  if (scene.task === 'gates') {
    fine = detailed
    actor.sample(10)
    run.advance(10)
    const guide = world.state.people[1].id
    world.say(guide, { text: 'This way.', volume: 'normal' })
    world.enqueue(guide, ...motion(scene.side, scene.motion === 'incidental'))
    actor.sample(40)
    actor.sample(70)
  } else if (rehearsal) actor.sample(10)
  else actor.sample(scene.task === 'listen' ? Math.ceil((contactTick + 1) / 10) * 10 : 0)
  return {
    trial,
    run,
    actor,
    id,
    rehearsal,
    inspectDetail() {
      fine = detailed
    },
    renderTime: () => renderMs,
  }
}

export function openExperiment(eyes: Eyes, scene: Scene, mode: Mode, detailed = false) {
  const { trial, run, actor, id, rehearsal, inspectDetail, renderTime } = prepare(
    eyes,
    scene,
    detailed,
  )
  const { world } = run
  return {
    input: () => actor.input(mode),
    act(choice: Decision) {
      const cursor = world.events.length
      const before = structuredClone(world.body(id))
      const items = structuredClone(world.state.items)
      const tick = world.state.tick
      inspectDetail()
      const accepted = actor.apply(choice, mode, rehearsal)
      const events = world.events.slice(cursor).filter((e) => e.actor === id)
      const after = world.body(id)
      const result = outcome(before, after, events, items)
      const gate = trial.setup.panels.find((p) => p.open)
      const crossed = gate && events.find((e) => e.kind === 'move' && e.to.z < gate.z)
      const origin = trial.setup.items[0]?.location,
        final = world.state.items[0]?.location
      return {
        packet: actor.input(mode),
        outcome: {
          tick,
          end: world.state.tick,
          accepted,
          ...(rehearsal && { interrupted: events.find((e) => e.kind === 'pause')?.tick ?? null }),
          ...result,
          crossed: crossed?.kind === 'move' ? side(before, crossed.to) : null,
          displacement:
            origin && 'at' in origin && final && 'at' in final
              ? distance(origin.at, final.at)
              : null,
        },
      }
    },
    archive: () => run.archive(),
    counts: () => ({ ...run.counts }),
    renderTime,
  }
}
