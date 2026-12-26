import { picture, type Sample } from '../perception/attention.ts'
import type { Observation, Sight, Image } from '../perception/evidence.ts'
import type { Run } from '../perception/run.ts'
import { activityRef } from './pending.ts'
import { distance } from '../core/plan.ts'
import type { Scene } from '../content/experiments.ts'
import type { Eyes } from '../perception/eyes.ts'
import { hz } from '../world/types.ts'
import { outcome, prepare, side } from './experiment.ts'
import { quietTicks, Scheduler, type Dispatch, type Response, type Schedule } from './scheduler.ts'

export type Settings = Schedule & { horizon?: number; decisionTicks?: number }

export type PrivateSample = Exclude<Observation, Sight> | (Image & { sense: 'sight' })

export function collect(samples: PrivateSample[], sample: Sample) {
  for (const o of sample.observations)
    samples.push(o.sense === 'sight' ? { sense: o.sense, ...picture(o) } : o)
}

// A decision never owns the clock. All observers sample the same world step.
export function clockStep(
  run: Run,
  schedules: Scheduler[],
  before?: (world: Run['world']) => void,
) {
  const signal = run.signals.length
  before?.(run.world)
  for (const scheduler of schedules) scheduler.beforeStep()
  run.step()
  for (const scheduler of schedules) scheduler.afterStep(signal)
}

// The same path handles a sequence of live clock pulses or one recorded
// elapsed time. The worker sees the study window, never a provider or inference speed.
export function openContinuous(eyes: Eyes, scene: Scene, schedule: Settings, detail = false) {
  const samples: PrivateSample[] = []
  const { trial, run, id, actor, rehearsal, inspectDetail, renderTime } = prepare(
    eyes,
    scene,
    detail,
    true,
    schedule.policy === 'deliberate'
      ? (seat, sample) => {
          if (seat === 0) collect(samples, sample)
        }
      : undefined,
  )
  const { world } = run
  const channel = run.channel(id)
  const scheduler = new Scheduler(run, eyes.projections, id, schedule)
  const tick = () => world.state.tick
  let dispatch: Dispatch | null = scheduler.request(actor.input('vision'))
  let cursor = world.events.length
  // Limit when a study may start a new turn. In-flight work gets to finish.
  const cutoff = schedule.decisionTicks == null ? Infinity : tick() + schedule.decisionTicks
  const horizon = schedule.horizon ?? 0
  if (!Number.isSafeInteger(horizon) || horizon < 0) throw Error('Invalid observation horizon')

  function step() {
    clockStep(run, [scheduler], rehearsal?.beforeStep)
  }

  function matching(serial: number) {
    if (!dispatch || dispatch.serial !== serial) throw Error('No matching decision')
    return dispatch.packet.tick
  }

  function advance(serial: number, ticks: number) {
    const end = matching(serial) + ticks
    if (!Number.isSafeInteger(end) || end < tick()) throw Error('Expected increasing elapsed ticks')
    while (tick() < end) step()
    return tick()
  }

  const activity = () => activityRef(world.body(id).active)
  const drain = () => samples.splice(0)
  function current() {
    return { dispatch, activity: activity(), samples: drain() }
  }
  function refresh(serial: number) {
    matching(serial)
    // Wait for the next ordinary exposure, without changing the gaze or
    // clearing the scheduler's inbox. No extra render at an arbitrary tick.
    const until = channel.sensors.untilNextView(tick())
    for (let i = 1; i < until; i++) step()
    channel.inspect = true
    step()
    return { packet: scheduler.refresh(serial), activity: activity(), samples: drain() }
  }

  function finishTurn(serial: number, answer: Parameters<Scheduler['finish']>[1], last: boolean) {
    const start = matching(serial)
    const resolved = tick()
    const result = scheduler.finish(serial, answer)
    if (result.status === 'finished') inspectDetail()
    dispatch = null
    if (result.status === 'expired') return { ...current(), start, resolved, result }
    settle(resolved, !last)
    return { ...current(), start, resolved, result }
  }

  function settle(resolved: number, more: boolean) {
    const body = world.body(id)
    const done = () => !body.active && !body.queue.length && tick() >= horizon
    const guard = Math.max(horizon, resolved) + quietTicks + 40 * hz
    do {
      if (tick() > guard) throw Error('No next observation')
      if (tick() + 1 >= cutoff) more = false
      if (!more && done() && channel.sensors.untilNextView(tick()) === 1) channel.inspect = true
      step()
    } while (more ? !scheduler.ready : !done() || channel.latest?.selected.tick !== tick())
    if (more) dispatch = scheduler.request()
  }

  function respond(serial: number, answer: Response, last: boolean | 'if-current') {
    const start = matching(serial)
    const resolved = tick()
    const before = structuredClone(world.body(id))
    const items = structuredClone(world.state.items)
    const applying = world.events.length
    const result = scheduler.resolve(serial, answer)
    if (!result.stale) inspectDetail()
    dispatch = null
    const stop = last === true || (last === 'if-current' && !result.stale)
    const more = !stop && scheduler.remaining > 0 && result.stale !== 'life'
    const body = world.body(id)
    // Sample the next private view even when the reply itself was declined.
    // On the last turn let already queued motion resolve, including contact.
    settle(resolved, more)

    // Only these post-hoc diagnostics join the actor's view to world truth.
    // A transfer during a wait belongs to previously started work.
    const events = world.events.slice(applying).filter((e) => e.actor === id)
    const during = world.events.slice(cursor, applying).filter((e) => e.actor === id)
    cursor = world.events.length
    const measure = outcome(before, body, events, items)
    const gate = trial.setup.panels.find((p) => p.open)
    const crossing =
      gate && [...during, ...events].find((e) => e.kind === 'move' && e.to.z < gate.z)
    const origin = trial.setup.items[0]?.location
    const final = world.state.items[0]?.location
    return {
      dispatch,
      outcome: {
        tick: start,
        resolved,
        end: tick(),
        ...result,
        ...measure,
        aim:
          measure.aim && !measure.failure && !measure.aim.contactedItem
            ? { ...measure.aim, reachedPoint: null }
            : measure.aim,
        interrupted: [...during, ...events].find((e) => e.kind === 'pause')?.tick ?? null,
        during: {
          transfers: during.filter((e) => e.kind === 'transfer'),
          failure: during.find((e) => e.kind === 'fail')?.why ?? null,
          paused: during.some((e) => e.kind === 'pause'),
        },
        crossed: crossing?.kind === 'move' ? side(trial.setup.people[0], crossing.to) : null,
        displacement:
          origin && 'at' in origin && final && 'at' in final ? distance(origin.at, final.at) : null,
      },
    }
  }

  return {
    input: () => dispatch,
    current,
    refresh,
    finishTurn,
    drain,
    advance,
    respond,
    counts: () => ({
      draws: run.counts.draws,
      attention: { ...scheduler.watch.counts },
      reasoning: { ...scheduler.counts },
    }),
    archive: () => {
      if (scheduler.busy) throw Error('Unresolved decision')
      return run.archive()
    },
    renderTime,
  }
}
