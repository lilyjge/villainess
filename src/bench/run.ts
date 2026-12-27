import {
  applicable,
  drive,
  g,
  hz,
  limit,
  setup,
  ticks,
  type Engine,
  type Pose,
  type Trial,
} from './fixture.ts'
import { mujoco, mujocoVersion } from './mujoco.ts'
import { rapier, rapierVersion } from './rapier.ts'

export const versions = { Rapier: rapierVersion, MuJoCo: mujocoVersion, Driven: rapierVersion }
export type Sample = Pose & {
  time: number
  goal: number
  torque: number
  force: number
  support: number
  impulse: number
  work: number
  saturated: number
}
export type Snapshot = {
  engine: Engine
  version: string
  trial: Trial
  substeps: number
  index: number
  sample: Sample
  state: number[]
}

// Each row describes the end of a solved interval. No renderer or
// wall-clock time enters the controller. Rebuild even the warm start.
export function openBench(engine: Engine, trial: Trial, substeps = 12, saved?: Snapshot) {
  if (!applicable(engine, trial))
    throw Error('Prescribed pad cannot swing freely or recoil. Drops share the Rapier load.')
  if (!Number.isInteger(substeps) || substeps < 1) throw Error('Expected positive integer substeps')
  if (
    saved &&
    (saved.version !== versions[engine] ||
      saved.engine !== engine ||
      saved.substeps !== substeps ||
      JSON.stringify(saved.trial) !== JSON.stringify(trial))
  )
    throw Error('Incompatible bench save')
  const rate = hz * substeps,
    dt = 1 / rate
  const solver =
    engine === 'MuJoCo'
      ? mujoco(trial, dt, saved?.state)
      : rapier(trial, dt, engine === 'Driven', saved?.state)
  const { kg } = setup(trial)
  let index = saved?.index ?? 0
  let previous: Sample = saved?.sample ?? {
    ...solver.read(),
    time: 0,
    goal: 0,
    torque: 0,
    force: 0,
    support: 0,
    impulse: 0,
    work: 0,
    saturated: 0,
  }
  return {
    current: () => previous,
    save: (): Snapshot => ({
      engine,
      version: versions[engine],
      trial,
      substeps,
      index,
      sample: previous,
      state: solver.save(),
    }),
    free: solver.free,
    step() {
      const { q, w } = previous
      const action = drive(trial, index / substeps, q, w)
      const torque = engine === 'Driven' ? 0 : action.torque
      const goal =
        engine === 'Driven' ? drive(trial, (index + 1) / substeps, q, w).goal : action.goal
      const padForce = solver.step(torque, goal, index >= (trial.remove ?? Infinity) * substeps)
      const p = solver.read()
      // External +X force on beam + carriage = support - pad force.
      // For a drop use vertical momentum balance on the block alone.
      const force = trial.drop ? kg * ((p.vy - previous.vy) * rate + g) : padForce
      const support =
        trial.drop || engine === 'Driven' ? 0 : (p.momentum - previous.momentum) * rate + force
      previous = {
        ...p,
        time: ++index / rate,
        goal,
        torque,
        force,
        support,
        impulse: previous.impulse + force * dt,
        work: previous.work + torque * (p.q - q),
        saturated: previous.saturated + (Math.abs(torque) === limit ? dt : 0),
      }
      return previous
    },
  }
}

export function run(engine: Engine, trial: Trial, substeps = 12, saved?: Snapshot) {
  const bench = openBench(engine, trial, substeps, saved)
  try {
    const rows = [bench.current()]
    for (let i = saved?.index ?? 0; i < ticks * substeps; i++) rows.push(bench.step())
    return rows
  } finally {
    bench.free()
  }
}
