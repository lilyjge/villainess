import { Group, Object3D, Vector3 } from 'three'
import { Actor } from './core/actor.ts'
import { Rig } from './motion/rig.ts'
import { animate } from './motion/animate.ts'
import { shade } from './art/paint.ts'

// Additional performers only exercise the renderer. They are deliberately
// absent from the protagonist's world state and share her geometry and maps.
const marks = [
  [-0.69, -1.35, 0.44],
  [0.69, -1.35, -0.52],
  [-1.82, -3.95, 0.41],
  [1.82, -3.95, -0.4],
  [-0.61, -3.65, -0.25],
  [0.61, -3.65, 0.32],
  [-1.48, -6.15, 0.65],
  [1.48, -6.15, -0.59],
  [0, -6.4, -0.25],
]
export type Count = 1 | 5 | 10
type Player = { rig: Rig; actor: Actor; nextCue: number; step: number }

function makePlayer(model: Object3D, index: number): Player {
  const actor = new Actor()
  const rig = new Rig(model, index === 0)
  const ground = shade(0.94, 0.77, 0.43),
    contact = shade(0.58, 0.42, 0.5)
  contact.position.y = 0.005
  rig.group.add(ground, contact)
  if (index) {
    const [x, z, yaw] = marks[index - 1]
    Object.assign(actor, { x, z, yaw, targetYaw: yaw })
  }
  return { rig, actor, nextCue: index * 0.43, step: index }
}

function rehearse(player: Player, index: number, dt: number) {
  const { actor } = player
  if (actor.time >= player.nextCue && actor.action === 'idle') {
    const [x, z, yaw] = marks[index - 1]
    const step = player.step++
    if (index === 3 || index === 4) {
      switch (step % 4) {
        case 0:
          actor.command({ action: 'walk', x, z: z + 1.1 })
          break
        case 1:
          actor.command({ action: 'listen' })
          break
        case 2:
          actor.command({ action: 'walk', x, z })
          break
        case 3:
          actor.command({ action: 'face', yaw })
          break
      }
      player.nextCue = actor.time + 1.5
    } else {
      if (step % 4 === 1) actor.command({ action: 'face', yaw: yaw + Math.sin(step * 2.13) * 0.56 })
      else actor.command({ action: step % 2 === 0 ? 'listen' : 'bow' })
      player.nextCue = actor.time + 3.15 + (index % 4) * 0.42
    }
  }
  actor.tick(dt)
}

export class Cast {
  group = new Group()
  lead: Player
  head = new Vector3()
  private players: Player[] = []
  private model: Object3D
  count: Count = 1
  constructor(model: Object3D) {
    this.model = model
    this.lead = makePlayer(model, 0)
    this.players.push(this.lead)
    this.group.add(this.lead.rig.group)
  }
  resize(count: Count) {
    while (this.players.length < count) {
      const player = makePlayer(this.model, this.players.length)
      this.players.push(player)
      this.group.add(player.rig.group)
    }
    this.players.forEach((p, i) => {
      p.rig.group.visible = i < count
    })
    this.count = count
  }
  tick(dt: number) {
    for (let i = 1; i < this.count; i++) rehearse(this.players[i], i, dt)
  }
  pose() {
    const { rig, actor } = this.lead
    for (let i = 1; i < this.count; i++) {
      const p = this.players[i]
      animate(p.rig, p.actor, i * 1.377)
    }
    const grip = animate(rig, actor)
    rig.world('Head', this.head)
    return grip
  }
}
