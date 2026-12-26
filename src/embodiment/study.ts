// Single-observer fixture. The ordinary scheduler owns attention, projection
// leases, life/activity checks and commands. Advance the world once per tick.
import { Controller } from '../agent/controller.ts'
import { activityRef } from '../agent/pending.ts'
import { Scheduler, type Dispatch } from '../agent/scheduler.ts'
import { interruption } from '../content/delivery.ts'
import { motion } from '../content/experiments.ts'
import { picture } from '../perception/attention.ts'
import type { Eyes } from '../perception/eyes.ts'
import { begin } from '../review.ts'
import { hz } from '../world/types.ts'
import { feedback } from './feedback.ts'
import { fixture, type StudyScene } from './fixtures.ts'

export type Options = {
  scene: StudyScene
  level: 'basic' | 'body' | 'space'
  history?: string[]
}

export function study(eyes: Eyes, { scene, level, history }: Options) {
  const trial = fixture(scene)
  const id = trial.setup.people[0].id
  const samples: unknown[] = []
  const sense = level === 'basic' ? null : feedback(eyes, level)
  const before = scene.task === 'delivery' ? interruption(scene) : null
  // Sparse history fixture. Each original greeting went through local hearing
  // in the same room. There is no simulation of the intervening months.
  if (history) {
    for (const [i, text] of history.entries()) {
      // Past rooms have independent projection buffers. Keep the dated
      // grid under the same private frame number as its original picture.
      const pastSense = level === 'space' ? feedback(eyes, level) : null
      const historical = 0 - i
      const past = begin(
        fixture({ task: 'visit', visitor: text }),
        (s, p, frame) => {
          const view = eyes.read(s, p, frame)
          if (pastSense && p === s.people[0]) {
            const { visibleSpace } = pastSense(s, p, frame)
            samples.push({
              frame: historical,
              visibleSpace: { ...visibleSpace, frame: historical },
            })
          }
          return view
        },
        (s) => {
          s.tick = i * hz
          eyes.arrange(s)
        },
        (seat, sample) => {
          if (seat !== 0) return
          for (const o of sample.observations) {
            if (o.sense === 'hearing') samples.push(o)
            if (o.sense === 'sight')
              samples.push({
                ...picture(o),
                sense: 'sight',
                frame: historical,
              })
          }
        },
      )
      past.step()
    }
  }
  const run = begin(
    trial,
    (s, p, frame) => {
      const view = eyes.read(s, p, frame)
      if (sense && p.id === id) samples.push({ frame, ...sense(s, p, frame) })
      return view
    },
    (s) => {
      if (history) s.tick = 90 * 86400 * hz
      eyes.arrange(s)
    },
    (seat, sample) => {
      if (seat === 0)
        for (const o of sample.observations)
          samples.push(o.sense === 'sight' ? { sense: o.sense, ...picture(o) } : o)
    },
  )
  const { world } = run
  const tick = () => world.state.tick
  const actor = new Controller(run, eyes.projections, id)
  if (scene.task === 'gates') {
    actor.sample(10)
    run.advance(10)
    const guide = trial.setup.people[1].id
    world.say(guide, { text: 'This way.', volume: 'normal' })
    world.enqueue(guide, ...motion(scene.side, scene.motion === 'incidental'))
    actor.sample(40)
    actor.sample(70)
  } else actor.sample(tick() + (trial.firstSample ?? 0))
  const channel = run.channel(id)
  const scheduler = new Scheduler(run, eyes.projections, id, {
    policy: 'deliberate',
    images: 128,
  })
  let dispatch: Dispatch | null = scheduler.request(actor.input('vision'))
  const drain = () => samples.splice(0)
  const activity = () => activityRef(world.body(id).active)
  const current = () => ({ dispatch, activity: activity(), samples: drain() })
  function step() {
    before?.(world)
    const cursor = run.signals.length
    scheduler.beforeStep()
    run.step()
    scheduler.afterStep(cursor)
  }
  function match(serial: number) {
    if (!dispatch || dispatch.serial !== serial) throw Error('Stale decision')
    return dispatch.packet.tick
  }
  return {
    current,
    drain,
    advance(serial: number, ticks: number) {
      const end = match(serial) + ticks
      if (!Number.isSafeInteger(end) || end < tick()) throw Error('Invalid time')
      while (tick() < end) step()
      return tick()
    },
    refresh(serial: number) {
      match(serial)
      while (channel.sensors.untilNextView(tick()) !== 1) step()
      channel.inspect = true
      step()
      return {
        packet: scheduler.refresh(serial),
        activity: activity(),
        samples: drain(),
      }
    },
    finishTurn(serial: number, answer: Parameters<Scheduler['finish']>[1], last: boolean) {
      const start = match(serial),
        resolved = tick()
      const result = scheduler.finish(serial, answer)
      dispatch = null
      const body = world.body(id)
      if (result.status !== 'expired') {
        for (;;) {
          if (tick() - resolved > 100 * hz) throw Error('Unsettled trial')
          const done = () => !body.active && !body.queue.length
          if (last && done() && channel.sensors.untilNextView(tick()) === 1) channel.inspect = true
          step()
          if (last ? done() && channel.latest?.selected.tick === tick() : scheduler.ready) break
        }
        if (!last) dispatch = scheduler.request()
      }
      return { ...current(), start, resolved, result }
    },
    finish() {
      if (dispatch || scheduler.busy) throw Error('Pending decision')
      return {
        archive: run.archive(),
        counts: {
          draws: run.counts.draws,
          attention: scheduler.watch.counts,
          reasoning: scheduler.counts,
        },
      }
    },
  }
}
