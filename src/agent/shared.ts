import type { Trial } from '../content/recordings.ts'
import { Protection } from './protection.ts'
import type { Eyes } from '../perception/eyes.ts'
import { begin } from '../review.ts'
import { moving } from '../world/rigid.ts'
import { rolling } from '../core/walking.ts'
import { feetReady } from '../world/footing.ts'
import { seatTicks } from '../world/posture.ts'
import { hz, type State } from '../world/types.ts'
import { clockStep, collect, type PrivateSample } from './continuous.ts'
import { guideHand, refineHand, renew } from './follow.ts'
import { Address } from './address.ts'
import { Facing } from '../perception/front.ts'
import { Cadence } from './cadence.ts'
import { PassingLook } from './passing-look.ts'
import { JointLook } from './joint-look.ts'
import { Visits } from './visits.ts'
import { PathMemory } from '../perception/path-memory.ts'
import { ongoing } from './pending.ts'
import { Scheduler, type Dispatch } from './scheduler.ts'

export type Window = {
  turns: number[]
  decisionTicks: number
  intervalTicks?: number
  horizon?: number
  openingOnly?: boolean
  detailOnRequest?: boolean
  approach?: boolean
  visibleClearance?: boolean
  predictMotion?: boolean
  coordinated?: boolean
  slide?: boolean
  writing?: boolean
  seating?: boolean
  tracking?: boolean
  following?: boolean
  guidedReach?: boolean
  handChange?: boolean
  impulses?: boolean
  steps?: boolean
  sequences?: boolean
  retrace?: boolean
  visitMemory?: boolean | 'voices'
  passingLooks?: boolean
  footsteps?: boolean
  gestureLooks?: boolean | 'dense'
  localRoutes?: boolean[]
  appearanceMemory?: boolean
  glimpses?: boolean | 'edges'
  briefMotion?: boolean
  faceOrientation?: boolean
}
type Route = { seat: number; serial: number; decision: number }
type Arrival = Route &
  Dispatch & {
    activity: string | null
    kind: 'open' | 'view'
    appearanceCues?: { tick: number; frame: number }[]
  }
type Answer = Parameters<Scheduler['finish']>[1]

// A host may keep several requests in flight. It drives one absolute tick,
// stopping at every earlier dispatch or exposure, even on a long replay jump.
// Only the packet and the actor's activity belong in a reasoning turn.
export function openShared(
  eyes: Pick<Eyes, 'arrange' | 'read' | 'projections'> & Partial<Pick<Eyes, 'detailed'>>,
  trial: Trial,
  {
    turns,
    decisionTicks,
    intervalTicks = 0,
    horizon = 0,
    openingOnly = false,
    detailOnRequest = false,
    approach = false,
    visibleClearance = false,
    predictMotion = false,
    coordinated = false,
    slide = false,
    writing = false,
    seating = false,
    tracking = false,
    following = false,
    guidedReach = false,
    handChange = false,
    impulses = false,
    steps = false,
    sequences = false,
    retrace = false,
    visitMemory = false,
    passingLooks = false,
    footsteps = false,
    gestureLooks = false,
    localRoutes = [],
    appearanceMemory = false,
    glimpses = false,
    briefMotion = false,
    faceOrientation = false,
  }: Window,
) {
  if (
    turns.length !== trial.setup.people.length ||
    ![decisionTicks, ...turns].every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(horizon) ||
    !Number.isSafeInteger(intervalTicks) ||
    intervalTicks < 0 ||
    horizon < 0
  )
    throw Error('Invalid shared study window')
  if (detailOnRequest && !eyes.detailed) throw Error('Missing detailed camera')
  const requested = new Map<string, number>()
  const trails = new Map(
    retrace ? trial.setup.people.map((p) => [p.id, new PathMemory()] as const) : [],
  )
  const samples: PrivateSample[][] = turns.map(() => [])
  // A later private search can attach a frame that never triggered attention.
  // Keep its pose available for independent visibility checks after the trial.
  const poses: State[] = []
  let renderMs = 0
  const run = begin(
    trial,
    (s, p, n) => {
      if (poses.at(-1)?.tick !== s.tick) poses.push(structuredClone(s))
      const start = performance.now()
      const detailed = requested.get(p.id) === s.tick
      if (detailed) requested.delete(p.id)
      const view = detailed ? eyes.detailed!(s, p, n) : eyes.read(s, p, n)
      if (view) trails.get(p.id)?.record(n, s.tick, p)
      renderMs += performance.now() - start
      return view
    },
    (s) => {
      eyes.arrange(s)
      eyes.projections.visibleClearance = visibleClearance
      if (appearanceMemory) eyes.projections.enableAppearances(s.people.map((p) => p.id))
      if (tracking) eyes.projections.enableTracking(s.people.map((p) => p.id))
      if (s.socialGaze === 'motion')
        eyes.projections.enableSpeechMotion(
          s.people.map((p) => p.id),
          gestureLooks === 'dense',
        )
    },
    (seat, sample) => collect(samples[seat], sample),
  )
  const { world } = run
  const tick = () => world.state.tick
  const actors = world.state.people.map((body, seat) => ({
    body,
    seat,
    channel: run.channel(body.id),
    protection: world.state.avoidance ? new Protection(109 + 113 * seat) : undefined,
    address: new Address(trial.profiles?.get(body.id)?.callWords, 109 + 113 * seat),
    gestures:
      gestureLooks && world.state.socialGaze === 'motion'
        ? new JointLook(109 + 113 * seat)
        : undefined,
    facing: faceOrientation && world.state.socialGaze === 'motion' ? new Facing() : undefined,
    cadence: footsteps && world.state.socialGaze ? new Cadence(109 + 113 * seat) : undefined,
    looking: passingLooks && world.state.socialGaze ? new PassingLook(109 + 113 * seat) : undefined,
    visits: visitMemory
      ? new Visits(trial.profiles?.get(body.id) ?? {}, 109 + 113 * seat)
      : undefined,
    scheduler: new Scheduler(run, eyes.projections, body.id, {
      policy: 'deliberate',
      coordinated,
      predictMotion,
      detailOnRequest,
      glimpses,
      briefMotion,
      images: 2 * turns[seat],
    }),
    route: null as Route | null,
    exposure: Infinity,
    lastEvent: 0,
    next: 0,
    closed: false,
    settled: false,
  }))
  for (const a of actors) {
    a.visits?.sample(0, a.body, false)
    const sight = a.channel.sight
    if (sight)
      a.protection?.observe(a.body, eyes.projections.nearby(a.body.id, sight.frame, sight.tick))
  }
  if (retrace) for (const a of actors) a.channel.path = trails.get(a.body.id)
  const schedules = actors.map((a) => a.scheduler)
  type Actor = (typeof actors)[number]
  let sequence = 0
  let settled = false
  let lastReply = 0
  let idleTicks = 0
  function describe(packet: Dispatch['packet']) {
    if (slide) packet.actions = [...packet.actions, 'slide']
    if (approach) packet.actions = [...packet.actions, 'approach']
    if (sequences) packet.actions = [...packet.actions, 'sequence']
    if (retrace) packet.actions = [...packet.actions, 'retrace']
    if (tracking) packet.actions = [...packet.actions, 'watch']
    if (tracking && following) packet.actions = [...packet.actions, 'follow']
    if (writing) packet.actions = [...packet.actions, 'write']
    if (seating) packet.actions = [...packet.actions, 'sit', 'stand']
    if (handChange) packet.actions = [...packet.actions, 'switch']
    if (impulses && world.state.dynamics) packet.actions = [...packet.actions, 'release', 'strike']
    if (steps) packet.actions = [...packet.actions, 'step']
    return packet
  }

  function open(a: Actor): Arrival {
    a.next = tick() + intervalTicks
    const opening = tick() === 0 ? run.input(a.body.id)! : undefined
    const { serial, packet } = a.scheduler.request(opening)
    if (a.channel.destinations) {
      const known = a.channel.destinations
      const nearby = packet.personal.places.filter(
        (place) =>
          Object.hasOwn(known, place) &&
          Math.hypot(a.body.x - known[place].x, a.body.z - known[place].z) < 0.85,
      )
      const effort = []
      for (let i = a.lastEvent; i < world.events.length; i++) {
        const e = world.events[i]
        if (e.actor !== a.body.id || e.kind !== 'fail') continue
        const sensation =
          e.why === 'out of reach'
            ? 'My arm could not stretch that far.'
            : e.why === 'blocked path'
              ? 'I could not get there.'
              : 'The movement did not work.'
        effort.push({ tick: e.tick, sensation })
      }
      a.lastEvent = world.events.length
      Object.assign(packet.personal, { nearby, effort })
      if (a.visits) {
        const recentStops = a.visits.recent(tick())
        const favourite = trial.profiles?.get(a.body.id)?.favourite
        if (recentStops.length) Object.assign(packet.personal, { recentStops })
        if (favourite) Object.assign(packet.personal, { favourite })
        if (localRoutes[a.seat] && packet.self.activity === 'idle') {
          const localRoute = a.visits.choose(tick(), a.body, packet.self.exertion)
          Object.assign(packet.personal, { localRoute: localRoute ?? null })
        }
      }
      if (approach) {
        const { yaw, pitch } = a.body.gaze
        Object.assign(packet.personal, {
          gazeDegrees: {
            yaw: Math.round((yaw * 180) / Math.PI),
            pitch: Math.round((pitch * 180) / Math.PI),
          },
        })
      }
    }
    const possibleFrontalView = a.facing?.takeCue(tick())
    if (possibleFrontalView) Object.assign(packet.personal, { possibleFrontalView })
    const possibleAddress = a.address.takeCue(tick())
    if (possibleAddress) Object.assign(packet.personal, { possibleAddress })
    const status = tracking && eyes.projections.tracker(a.body.id)?.status
    if (status) Object.assign(packet.personal, { tracking: status })
    const cues = appearanceMemory && eyes.projections.similarAppearance(a.body.id, tick())
    a.route = { seat: a.seat, serial, decision: ++sequence }
    return {
      ...a.route,
      kind: 'open',
      ...(cues && cues.length ? { appearanceCues: cues } : {}),
      packet: describe(packet),
      activity: ongoing(a.body),
    }
  }

  // Seat-local serials and frame numbers can coincide. Check the unique
  // dispatch too, before touching a pending slot or its leased projection.
  function pending({ seat, serial, decision }: Route) {
    const a = actors[seat]
    if (
      !a?.route ||
      a.route.seat !== seat ||
      a.route.serial !== serial ||
      a.route.decision !== decision ||
      a.exposure !== Infinity
    )
      throw Error('No matching pending decision')
    return a
  }

  function observe(route: Route) {
    const a = pending(route)
    a.exposure = tick() + a.channel.sensors.untilNextView(tick())
    if (detailOnRequest) requested.set(a.body.id, a.exposure)
    return a.exposure
  }

  function finishTurn(route: Route, answer: Answer) {
    const a = pending(route)
    const result = a.scheduler.finish(route.serial, answer)
    if (
      retrace &&
      answer?.action &&
      'retrace' in answer.action &&
      result.status === 'finished' &&
      result.motion === 'rejected'
    )
      a.scheduler.progress()
    const tracker = tracking && eyes.projections.tracker(a.body.id)
    const motion = answer?.action?.action
    if (
      tracker &&
      tracker.active &&
      motion &&
      motion !== 'watch' &&
      motion !== 'follow' &&
      (motion !== 'wait' || tracker.walking || tracker.reaching) &&
      result.status === 'finished' &&
      result.motion === 'issued'
    ) {
      tracker.stop()
      if (a.body.fixation?.motion) world.releaseGaze(a.body.id)
    }
    const action = answer?.action
    if (
      guidedReach &&
      tracker &&
      result.status === 'finished' &&
      result.motion === 'issued' &&
      action &&
      (action.action === 'reach' || action.action === 'accept')
    ) {
      guideHand(a.body, tracker, tick(), action.frame, action.uv)
    }
    a.route = null
    a.closed = route.serial >= turns[a.seat] || result.status === 'expired'
    lastReply = tick()
    return { tick: lastReply, result }
  }

  // Freeze admissions on a recorded budget boundary, letting pending
  // requests, leased views and already committed work finish normally.
  function closeAdmissions() {
    decisionTicks = tick()
  }
  const arrivals = actors.map(open)
  let archived = 0
  function advance(until: number) {
    if (!Number.isSafeInteger(until) || until < tick()) throw Error('Expected an absolute tick')
    const eyeMovements: State[] = []
    // A vocal onset is a private memory boundary for the waiting speaker
    // and a public clock boundary for captions. Finish the complete tick.
    const onsets: number[] = []
    while (!settled && !arrivals.length && !onsets.length && tick() < until) {
      const next = tick() + 1
      // A study limit closes new turns only. Await every pending reply,
      // finish physical work and capture a final ordinary view for each body.
      const idle =
        next >= horizon &&
        actors.every(
          (a) =>
            !a.route &&
            (a.closed || next >= decisionTicks) &&
            !a.body.active &&
            !a.body.bend &&
            (!a.body.support || a.body.support.descent === seatTicks) &&
            !a.body.fixation &&
            !a.body.glance?.sector &&
            !a.body.utterance &&
            !a.body.prepared &&
            !a.body.expression &&
            !a.body.head &&
            !rolling(a.body) &&
            feetReady(a.body) &&
            !a.channel.sensors.listening.busy &&
            !a.body.queue.length,
        )
      // Capture the fall and its consequences before the final views.
      // A frictionless roll still has a bounded observation window.
      idleTicks = idle ? idleTicks + 1 : 0
      const settling =
        idle && (!world.state.dynamics || !moving(world.state) || idleTicks > hz * 10)
      if (
        next > Math.max(horizon, decisionTicks, lastReply) + (sequences ? 120 : 40) * hz &&
        !actors.some(
          (a) => a.body.prepared || a.body.utterance || a.channel.sensors.listening.busy,
        ) &&
        !actors.some((a) => a.route)
      )
        throw Error('Physical work exceeded study window')
      for (const a of actors) {
        if (
          next === a.exposure ||
          (settling && !a.settled && a.channel.sensors.untilNextView(tick()) === 1)
        )
          a.channel.inspect = true
      }
      const before = world.events.length
      const waiting = world.state.turnTaking && actors.filter((a) => a.body.prepared)
      const firstSignal = run.signals.length
      clockStep(run, schedules)
      for (let i = firstSignal; i < run.signals.length; i++) {
        const { seat, observed } = run.signals[i]
        if (observed.sense === 'hearing') {
          actors[seat].address.hear(observed)
          actors[seat].cadence?.hear(observed)
          if (visitMemory === 'voices') {
            const { visits, body } = actors[seat]
            visits?.hear(observed, body, body.active?.command.action === 'walk')
          }
        }
      }
      if (waiting) for (const a of waiting) if (a.body.speechFrom === tick()) onsets.push(a.seat)
      if (visitMemory) {
        for (let i = before; i < world.events.length; i++) {
          const e = world.events[i]
          if (e.kind === 'start' || e.kind === 'finish' || e.kind === 'cancel' || e.kind === 'fail')
            actors.find((a) => a.body.id === e.actor)?.visits?.effect(e)
        }
        if (next % 10 === 0)
          for (const a of actors)
            a.visits?.sample(next, a.body, a.body.active?.command.action === 'walk')
      }
      // A missing capability may produce no tactile or visible change.
      // Wake just the requester on an ordinary exposure. The diagnostic
      // stays in the developer log.
      if (sequences)
        for (let i = before; i < world.events.length; i++) {
          const event = world.events[i]
          if (event.kind === 'gap')
            actors.find((a) => a.body.id === event.actor)?.scheduler.progress()
        }
      if (tracking || world.state.socialGaze || world.state.avoidance) {
        let moved = false
        for (const a of actors) {
          if (a.address.step(a.body, world.state)) moved = true
          if (a.cadence?.step(a.body, tick())) moved = true
          const sight = a.channel.sight
          if (sight?.tick !== tick()) continue
          if (
            a.protection?.observe(a.body, eyes.projections.nearby(a.body.id, sight.frame, tick()))
          )
            moved = true
          a.facing?.observe(
            tick(),
            eyes.projections.facing(a.body.id, sight.frame, tick(), a.body.yaw + a.body.gaze.yaw),
          )
          const follow = tracking ? eyes.projections.tracker(a.body.id) : undefined
          if (!follow?.active) {
            if (
              a.looking?.observe(a.body, tick(), (sector) =>
                eyes.projections.orient(a.body.id, sight.frame, tick(), sector),
              )
            ) {
              moved = true
              if (predictMotion && a.body.glance?.start === tick()) a.scheduler.noticed()
            }
            if (
              a.gestures?.observe(a.body, tick(), () =>
                eyes.projections.gestures(
                  a.body.id,
                  sight.frame,
                  tick(),
                  a.body.yaw + a.body.gaze.yaw,
                ),
              )
            )
              moved = true
            const glance = a.body.glance
            if (
              glance?.sector &&
              !glance.patch &&
              tick() >= glance.start &&
              tick() - glance.start <= 33
            ) {
              const target = eyes.projections.orient(a.body.id, sight.frame, tick(), glance.sector)
              if (target) {
                glance.patch = target
                moved = true
              }
            }
            continue
          }
          if (follow.reaching) {
            if (refineHand(a.body, follow, tick())) moved = true
          } else if (renew(world, a.body, follow)) moved = true
          else a.scheduler.progress()
        }
        if (moved) eyeMovements.push(structuredClone(world.state))
      }
      for (const a of actors) {
        if (settling && a.channel.sight?.tick === tick()) a.settled = true
        if (tick() === a.exposure) {
          const route = a.route!
          a.exposure = Infinity
          arrivals.push({
            ...route,
            kind: 'view',
            packet: describe(a.scheduler.refresh(route.serial)),
            activity: ongoing(a.body),
          })
        } else if (
          !a.closed &&
          !a.body.prepared &&
          tick() >= a.next &&
          tick() < decisionTicks &&
          a.scheduler.ready
        )
          arrivals.push(open(a))
      }
      settled = actors.every((a) => a.settled)
    }
    // Long performances already persist every exposure in the private
    // histories. Keep the opening views and all poses and effects here.
    // Do not mutate any live channel or the views leased for a pending aim.
    if (openingOnly) {
      while (archived < run.moments.length) {
        const moment = run.moments[archived++]
        if (moment.state.tick > 0) moment.witnesses = []
      }
    }
    return {
      tick: tick(),
      arrivals: arrivals.splice(0),
      samples: samples.map((s) => s.splice(0)),
      done: settled,
      ...(eyeMovements.length ? { eyeMovements } : {}),
      ...(onsets.length ? { onsets } : {}),
    }
  }

  function finish() {
    if (!settled) throw Error('Unfinished shared trial')
    const archive = run.archive()
    const selected = new Set(archive.moments.map((m) => m.state.tick))
    for (const state of poses)
      if (!selected.has(state.tick)) archive.moments.push({ state, witnesses: [] })
    archive.moments.sort((a, b) => a.state.tick - b.state.tick)
    return {
      archive,
      counts: {
        draws: run.counts.draws,
        actors: schedules.map((s) => ({ attention: s.watch.counts, reasoning: s.counts })),
      },
      renderMs,
    }
  }
  return { advance, observe, finishTurn, finish, closeAdmissions, snapshot: () => world.state }
}
