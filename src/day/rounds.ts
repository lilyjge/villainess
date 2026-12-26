import { distance } from '../core/plan.ts'
import { hear } from '../perception/sensors.ts'
import type { Sound } from '../perception/evidence.ts'
import type { Body, Command, Event, XYZ } from '../world/types.ts'
import { Repeat } from '../agent/repeat.ts'
import { Protection } from '../agent/protection.ts'
import { Company } from '../agent/company.ts'
import { Address } from '../agent/address.ts'
import { Courtesy } from '../agent/courtesy.ts'
import { Remarks } from '../agent/remarks.ts'
import { Greeting } from '../agent/greeting.ts'
import { Cadence } from '../agent/cadence.ts'
import { PassingLook } from '../agent/passing-look.ts'
import { SilentLook } from '../agent/silent-look.ts'
import { JointLook } from '../agent/joint-look.ts'
import { ListeningPause } from '../agent/response.ts'
import type { Eyes } from '../perception/eyes.ts'
import { Visits } from '../agent/visits.ts'
import { feltWork } from '../world/effort.ts'
import { held } from '../world/geometry.ts'
import { World } from '../world/world.ts'
import { Encounters } from '../perception/encounters.ts'
import { Listening } from '../perception/listening.ts'
import type { Person, Setting } from '../content/setting.ts'
import type { Profile } from '../perception/run.ts'
import { cast, dayScene, type Resident } from './room.ts'

type Routine = Person & Partial<Pick<Resident, 'delivery' | 'rounds' | 'words'>>

// Local preview uses explicit routine data, never interprets a free-text goal.
// The same physical commands and hearing rules apply in both modes.
const look = (yaw = 0, pitch = 0.045): Command => ({
  action: 'look',
  gaze: { yaw, pitch },
})
const wait = (ticks: number): Command => ({ action: 'wait', ticks })
const toPoint = ([x, y, z]: number[]) => ({ x, y, z })
export class Habit {
  activity = ''
  destination = ''
  heard: Sound[] = []
  private next = 0
  private stops: string[] = []
  private lastSpoke = -1800
  private remarks: Remarks
  private courtesy?: Courtesy
  private respond?: Sound
  private acknowledge?: number
  private lastSignal = -600
  private settled?: string
  private jobClosed = false
  private seed: number
  private person: Pick<Routine, 'words' | 'rounds' | 'delivery'>
  private places: NonNullable<Profile['destinations']>
  readonly address: Address
  readonly listening = new Listening()
  readonly encounters = new Encounters()
  readonly repeat?: Repeat
  readonly response: ListeningPause
  readonly greeting: Greeting
  readonly cadence: Cadence
  readonly looking: PassingLook
  readonly gestures: JointLook
  readonly silent: SilentLook
  readonly visits: Visits
  readonly company?: Company
  readonly protection: Protection
  choice?: ReturnType<Visits['choose']>
  constructor(person: Routine, seed: number, profile: Profile) {
    this.seed = seed
    this.protection = new Protection(seed)
    if (person.lesson) this.repeat = new Repeat(person.lesson)
    if (person.joinWalks) this.company = new Company(seed)
    this.remarks = new Remarks(person.words)
    if (person.localSpeech) this.courtesy = new Courtesy(person.localSpeech, seed)
    this.address = new Address(profile.callWords, seed)
    this.response = new ListeningPause(seed, this.encounters)
    this.greeting = new Greeting(seed, this.encounters)
    this.cadence = new Cadence(seed)
    this.looking = new PassingLook(seed)
    this.gestures = new JointLook(seed)
    this.silent = new SilentLook(seed)
    this.visits = new Visits(profile, seed)
    this.places = profile.destinations ?? {}
    const known = (name: string) => Object.hasOwn(this.places, name)
    this.person = {
      words: person.words,
      rounds: person.rounds?.filter(known),
      delivery:
        person.delivery && known(person.delivery.from) && known(person.delivery.to)
          ? person.delivery
          : undefined,
    }
  }
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  // The last look came before this tick's body and sound update. Recheck
  // the ear before speaking. The log can now capture the actual onset.
  accompany(world: World, p: Body) {
    if (!this.courtesy) return false
    const { tick } = world.state
    const occasion = this.response.acknowledged(tick - 1)
      ? 'acknowledge'
      : this.greeting.signed(tick - 1) && !this.response.hearing
        ? 'greet'
        : undefined
    if (!occasion) return false
    const text = this.courtesy.consider(tick, p, occasion)
    if (!text || !world.say(p.id, { text, volume: 'normal' })) return false
    this.lastSpoke = tick
    return true
  }
  listen(sound: Sound, visual = false) {
    const addressed = visual && this.address.hear(sound)
    if (sound.words) {
      this.heard.push(sound)
      if (this.heard.length > 8) this.heard.shift()
      // Sighted listeners handle a nearby voice in ListeningPause.
      // Voices from behind may still prompt a turn to look.
      if (addressed || (visual && sound.bearing !== 'behind')) return
      // A local listener can respond in the middle of a long walk.
      // No semantic agreement or change of goal follows from the motion.
      if (
        !visual &&
        sound.bearing === 'ahead' &&
        sound.strength !== 'faint' &&
        sound.tick - this.lastSignal > 480 &&
        this.acknowledge === undefined
      ) {
        this.acknowledge = sound.tick + 13 + (this.seed % 12)
      }
    }
    if (sound.tick - this.lastSpoke < 900) return
    if (sound.words || (!this.respond && sound.sound === 'step' && this.random() < 0.17))
      this.respond = sound
  }
  decide(
    world: World,
    p: Body,
    picture?: () => XYZ | undefined,
    camera?: Partial<Pick<Eyes, 'study'>>,
  ) {
    if (this.repeat?.step(world, p, this.places, camera)) {
      this.activity = this.repeat.activity
      return
    }
    const visual = !!picture
    const { tick } = world.state
    const issue = (...actions: Command[]) => world.enqueue(p.id, ...actions)
    const remark = (text: string) => {
      this.lastSpoke = tick
      world.express(p.id, { smile: 0.13, lift: 0.16, knit: 0, widen: 0.23, holdSeconds: 0.55 })
      issue({ action: 'speak', voice: { volume: 'normal', text }, ticks: 92 })
    }
    const carrying = held(world.state, p, 'right')
    const job = this.jobClosed ? undefined : this.person.delivery
    if (this.acknowledge !== undefined && tick >= this.acknowledge) {
      this.acknowledge = undefined
      if (
        !p.utterance &&
        !p.recovery &&
        p.gaze.pitch < 0.43 &&
        (!p.active || ['walk', 'wait', 'look'].includes(p.active.command.action)) &&
        world.gesture(p.id, { axis: 'pitch', degrees: 6 + (this.seed % 5), cycles: 1 })
      )
        this.lastSignal = tick
    }
    if (picture && this.remarks.looking) {
      const line = this.remarks.attend(tick, p, picture)
      if (!p.active && !p.queue.length && !p.glance?.called) {
        if (line) {
          world.fixate(p.id, line.point, 54)
          remark(line.text)
        }
        issue(look())
        return
      }
    }
    if (p.active || p.queue.length || tick < this.next || p.glance?.called) return
    const voice = this.respond
    this.respond = undefined
    if (voice && tick - voice.tick < 130 && (!job || !carrying)) {
      const yaw = { ahead: 0, behind: Math.PI, left: 1.23, right: -1.23 }[voice.bearing]
      this.activity = voice.words ? 'Listening' : 'Looking up'
      issue(
        wait(12),
        Math.abs(yaw) > 1.4 ? { action: 'turn', yaw: p.yaw + yaw } : look(yaw * 0.77),
        wait(28),
      )
      if (!visual && voice.words && this.random() < 0.65) {
        this.lastSpoke = tick
        world.express(p.id, { smile: 0.45, lift: 0.05, knit: 0, widen: 0, holdSeconds: 1.36 })
        issue({ action: 'bow', lowerEyes: this.random() < 0.7 })
      } else if (visual && !voice.words && this.person.words?.length) {
        if (this.remarks.consider(tick, this.random())) return
      } else if (!voice.words && this.person.words?.length && this.random() < 0.48) {
        // Preserve the graphics-free choreography when no camera is attached.
        remark(this.person.words[Math.floor(this.random() * this.person.words.length)])
      }
      issue(look())
      return
    }
    if (!this.destination) {
      const stay = !job && this.visits.staying(tick, p)
      if (stay) {
        const target = this.places[stay.place]
        if (this.settled !== stay.place) {
          this.settled = stay.place
          if (!p.support) {
            issue({ action: 'turn', yaw: target.yaw ?? p.yaw })
            if (target.rest && distance(p, target) < 0.08) issue({ action: 'sit', at: target.rest })
          }
        }
        this.activity = (p.support ? 'Resting at ' : 'Spending time at ') + stay.place.toLowerCase()
        // Look around in short bouts so a fresh sound or meeting can
        // take priority. Do not queue the rest of the intended stay.
        const center = this.random() < 0.45
        const yaw = (this.random() - 0.5) * (center ? 0.32 : 1.6)
        const pitch = (center ? (target.pitch ?? 0.08) : 0.02) + (this.random() - 0.42) * 0.29
        issue(
          look(yaw, pitch),
          wait(Math.min(stay.ticks, 53 + Math.floor(this.random() ** 2 * 245))),
        )
        return
      }
      if (this.settled) {
        this.settled = undefined
        if (p.support) {
          issue(look(), { action: 'stand' })
          return
        }
      }
      if (job) this.destination = carrying ? job.to : job.from
      else {
        if (this.person.rounds) {
          // The prepared gallery walk keeps its demonstration route.
          if (!this.stops.length) this.stops = [...this.person.rounds]
          const index = this.stops.length >= 3 && tick > 0 && this.random() < 0.35 ? 1 : 0
          this.destination = this.stops.splice(index, 1)[0] ?? ''
        } else {
          this.choice = this.visits.choose(tick, p, feltWork(p.work))
          this.destination = this.choice?.place ?? ''
        }
        if (!this.destination) {
          this.activity = 'Looking around'
          issue(
            look(this.random() * 1.5 - 0.75, this.random() * 0.28),
            wait(80 + Math.floor(this.random() * 150)),
            look(),
          )
          return
        }
      }
      const target = this.places[this.destination]
      if (distance(p, target) > 0.04) {
        this.activity = 'Walking to ' + this.destination.toLowerCase()
        issue(look(), {
          action: 'walk',
          to: { x: target.x, z: target.z },
          ...(!job && world.state.passing ? { facing: target.yaw, allowNear: true } : {}),
        })
        return
      }
    }
    const target = this.places[this.destination]
    if (distance(p, target) > (!world.state.passing || job || p.last !== 'arrive' ? 0.08 : 0.84)) {
      // A stopped body waits before choosing a fresh route. No automatic success.
      this.activity = 'Making room'
      this.destination = ''
      this.next = tick + 54 + Math.floor(this.random() * 90)
      if (job && carrying && this.random() < 0.3) {
        const alternatives = Object.values(this.places).filter((m) => distance(m, target) > 0.9)
        const stop = alternatives.sort((a, b) => distance(a, target) - distance(b, target))[0]
        if (stop) issue({ action: 'walk', to: { x: stop.x, z: stop.z } })
      }
      return
    }
    issue({ action: 'turn', yaw: target.yaw ?? p.yaw })
    if (job) {
      this.activity = carrying ? 'Setting down a load' : 'Reaching for a load'
      issue(
        look(-0.2, 0.84),
        wait(15),
        {
          action: carrying ? 'place' : 'reach',
          hand: 'right',
          at: toPoint(carrying ? job.put : job.pick),
        },
        look(),
      )
    } else if (this.choice?.reason === 'stay' || this.choice?.reason === 'resume') {
      this.settled = this.destination
      this.activity = 'Arriving at ' + this.destination.toLowerCase()
      if (target.rest && distance(p, target) < 0.08) issue({ action: 'sit', at: target.rest })
      issue(look(0, target.pitch), wait(45))
    } else if (target.rest && distance(p, target) < 0.08) {
      this.activity = 'Resting at ' + this.destination.toLowerCase()
      issue(
        { action: 'sit', at: target.rest },
        wait(85),
        look(this.random() - 0.5, 0.05 + this.random() * 0.12),
        wait(112 + Math.floor(this.random() * 148)),
        look(),
        { action: 'stand' },
      )
    } else {
      this.activity = 'Pausing at ' + this.destination.toLowerCase()
      issue(
        look(this.random() - 0.5, 0.04 + this.random() * 0.21),
        wait(66 + Math.floor(this.random() * 145)),
        look(),
      )
    }
    this.destination = ''
  }
  takingOver(tick: number) {
    this.repeat?.interrupt(tick, 'manual control')
    // Retain recent sounds, known places and the remaining personal circuit.
    // A greeting heard while the body is occupied must not replay on handback.
    this.company?.clear()
    this.protection.clear()
    this.remarks.clear()
    this.acknowledge = undefined
    this.respond = undefined
    this.response.clear()
    this.encounters.clearFocus()
    this.address.clear()
    this.gestures.clear()
    this.silent.clear()
    this.greeting.clear()
    this.cadence.clear()
    this.looking.clear()
    this.choice = undefined
    this.settled = undefined
    this.destination = ''
    this.activity = ''
  }
  effect(e: Event) {
    this.visits.effect(e)
    this.repeat?.effect(e)
    if (e.kind === 'voice') {
      this.remarks.remember(e.voice.text, e.tick)
      this.courtesy?.remember(e.voice.text, e.tick)
    }
    if (e.kind === 'transfer' && 'at' in e.to && !e.via) this.jobClosed = true
    if (e.kind === 'fail' && e.why !== 'blocked path') {
      this.activity = 'Reconsidering'
      this.next = e.tick + 180
      if (e.why === 'miss') this.jobClosed = true
    }
  }
}
export class Rounds {
  world: World
  minds: Habit[]
  private trial
  private sensors?: Pick<Eyes, 'listen' | 'projections'> &
    Partial<Pick<Eyes, 'peripheral' | 'study'>>
  private guide?: number
  get guided() {
    return this.guide
  }
  guideSeat(seat?: number, keepMotion = false) {
    if (seat === this.guide) return
    const { people } = this.world.state
    if (seat !== undefined && !people[seat]) throw Error('Unknown resident')
    const previous = this.guide
    if (previous !== undefined) {
      // Finish the latest motion before resuming the routine. Locomotion
      // already starts with a rise for a seated body.
      this.minds[previous].takingOver(this.world.state.tick)
    }
    this.guide = seat
    if (seat !== undefined) {
      this.minds[seat].takingOver(this.world.state.tick)
      const id = people[seat].id
      if (!keepMotion) this.world.cancel(id)
    }
  }
  known(seat: number) {
    const p = this.world.state.people[seat]
    return this.trial.profiles?.get(p.id)?.destinations ?? {}
  }
  constructor(
    residents: Routine[] = cast,
    seed = 109,
    setting?: Setting,
    northHall = true,
    bench = northHall,
    screens = true,
  ) {
    this.trial = dayScene({
      residents,
      setting,
      decorate: true,
      responsive: true,
      pacedSpeech: true,
      voiceMemory: true,
      competingSpeech: true,
      passing: 'adaptive',
      timedOffers: true,
      balanced: true,
      planted: true,
      momentum: true,
      pivots: true,
      inertia: true,
      interoception: true,
      eyeHead: true,
      lowReach: true,
      leanReach: true,
      gatherSleeves: true,
      followHand: true,
      dynamics: true,
      avoidance: true,
      contactRoutes: true,
      carryLoads: true,
      loadDynamics: 'impacts',
      northHall,
      bench,
      screens,
      joinery: !setting,
    })
    this.world = new World(this.trial.setup)
    this.minds = residents.map(
      (r, i) =>
        new Habit(r, seed + 113 * i, this.trial.profiles!.get(this.world.state.people[i].id)!),
    )
  }
  // Attach before the initial snapshot. A command-only recording has no
  // optical feedback and can still be played by stepping the World alone.
  observe(
    eyes: Pick<Eyes, 'arrange' | 'projections' | 'listen'> &
      Partial<Pick<Eyes, 'peripheral' | 'study'>>,
  ) {
    const s = this.world.state
    if (this.sensors) throw Error('The listeners already have a camera')
    if (!s.responsive) return
    s.socialGaze ??= 'motion'
    eyes.arrange(s)
    eyes.projections.enableSpeechMotion(s.people.map((p) => p.id))
    eyes.projections.enableEncounters(s.people.map((p, i) => [p.id, this.minds[i].encounters]))
    eyes.projections.enableTracking(
      s.people.filter((_, i) => this.minds[i].company).map((p) => p.id),
    )
    this.sensors = eyes
  }
  step(capture?: (changed: boolean) => void) {
    const { world, minds } = this
    const { people } = world.state
    const before = world.events.length
    let attended = false
    const revisions = capture && people.map((p) => p.revision)
    people.forEach((p, i) => {
      if (world.state.tick % 10 === 0)
        minds[i].visits.sample(world.state.tick, p, p.active?.command.action === 'walk')
      if (i === this.guide) return
      const mind = minds[i]
      let picture: (() => XYZ | undefined) | undefined
      if (this.sensors) {
        const sensors = this.sensors
        const { tick } = world.state
        if (mind.address.step(p, world.state)) attended = true
        if (mind.cadence.step(p, tick)) attended = true
        let seen = false
        if (
          mind.response.step(
            world,
            p,
            (sector) => {
              seen = true
              return sensors.listen(world.state, p, sector)
            },
            mind.greeting.active,
          )
        )
          attended = true
        const heading = p.yaw + p.gaze.yaw
        const scan = () => {
          seen = true
          return sensors.listen(world.state, p, { heading, side: 0, headroom: true })
        }
        picture = () =>
          seen
            ? sensors.projections.orient(p.id, tick, tick, { heading, side: 0, headroom: true })
            : scan()
        if (
          (seen ||
            (!mind.response.hearing &&
              (mind.looking.due(tick) || mind.gestures.confirmAt(tick)))) &&
          mind.gestures.observe(
            p,
            tick,
            () => {
              if (!seen) scan()
              return sensors.projections.gestures(p.id, tick, tick, heading)
            },
            mind.response.active,
          )
        )
          attended = true
        if (mind.response.active) {
          if (mind.greeting.active) mind.greeting.clear()
          return
        }
        if (
          mind.greeting.step(world, p, mind.looking.due(tick), mind.response.hearing, () => {
            if (!seen) scan()
            return sensors.projections.facing(p.id, tick, tick, heading)
          })
        )
          attended = true
        if (mind.greeting.active) return
        if (
          mind.company?.step(
            world,
            p,
            sensors.projections,
            mind.looking.due(tick),
            mind.response.hearing,
            picture,
          )
        )
          attended = true
        if (p.paused?.reason === 'company') return
        if (
          !mind.response.hearing &&
          mind.silent.step(
            world,
            p,
            mind.looking.due(tick),
            (detector) => {
              if (!seen) scan()
              return sensors.projections.briefMotion(p.id, tick, tick, heading, detector)
            },
            scan,
          )
        )
          attended = true
        if (
          !mind.response.hearing &&
          mind.looking.due(tick) &&
          mind.looking.observe(p, tick, (sector) =>
            seen
              ? sensors.projections.orient(p.id, tick, tick, sector)
              : sensors.listen(world.state, p, sector),
          )
        )
          attended = true
      }
      // A saved local pause can outlive the listener who initiated it.
      if (
        (p.paused?.reason === 'listening' ||
          p.paused?.reason === 'greeting' ||
          p.paused?.reason === 'company') &&
        !p.active &&
        !p.queue.length &&
        world.resume(p.id)
      )
        return
      mind.decide(world, p, picture, this.sensors)
    })
    const sensors = this.sensors
    if (world.state.avoidance && sensors?.peripheral)
      for (const [i, p] of people.entries()) {
        const reflex = minds[i].protection
        if (
          i !== this.guide &&
          reflex.due(world.state.tick) &&
          reflex.observe(p, sensors.peripheral(world.state, p))
        )
          attended = true
      }
    const changed =
      !!revisions &&
      (attended ||
        world.events.length !== before ||
        people.some((p, i) => p.revision !== revisions[i]))
    world.step()
    let spoke = false
    if (sensors)
      people.forEach((p, i) => {
        if (i !== this.guide && minds[i].accompany(world, p)) spoke = true
      })
    capture?.(changed || spoke)
    people.forEach((p, i) => {
      const mind = minds[i]
      const sounds: Sound[] = []
      const profile = this.trial.profiles?.get(p.id)
      for (let j = before; j < world.events.length; j++) {
        const e = world.events[j]
        if (p.id === e.actor) mind.effect(e)
        else {
          const sound = hear(world.state, p, e, profile?.familiar)
          if (sound && e.kind === 'word') {
            if (this.sensors && i !== this.guide) mind.response.hear(p, sound)
            mind.listening.receive(e.actor, sound, sounds)
          } else if (sound) sounds.push(sound)
        }
      }
      mind.listening.advance(world.state, sounds)
      for (const sound of sounds) {
        if (this.sensors && i !== this.guide) mind.cadence.hear(sound)
        mind.visits.hear(sound, p, p.active?.command.action === 'walk')
        mind.listen(sound, !!this.sensors)
      }
    })
    // The local preview can run indefinitely. Keep only recent onsets for captions.
    if (world.state.tick % 600 === 0) {
      const first = world.events.findIndex((e) => e.tick > world.state.tick - 900)
      world.events.splice(0, first < 0 ? world.events.length : first)
    }
  }
}
