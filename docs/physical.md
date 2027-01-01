# Operating the physical world

**Earlier controller studies.** The lab now opens on [Human anatomy](anatomy.md). The studies below retain their original bodies for comparison and replay. To try direct joints with the new figure in any of these rooms, choose **Setup → Adult anatomy**. This also removes scripts and scheduled pushes.

[Compare runs](../test-results/body/Physical.html) · [Operate a body](../test-results/body/Body.html) · [Original lab guide](body.md) · [Plan](../PLAN.md#physical-simulation-plan)

The lab runs locally in a WebGL 2 browser. The [short silent walkthrough](../test-results/body/Physical.mp4) shows actual lab playback and the delivered private images. The comparison page uses saved images and measurements. It does no simulation until you open a replay in the lab. If the local files are missing, [build the lab](#reproduce-the-checks) first. The measurements are optional for free play.

For the lowest load, use the film or the comparison page. Both work without a running solver. The lab starts paused. For a single manual attempt, one detailed body is enough.

## A first visit

1. **Try a body without a script.** Select **Free play · full controls**. Under **Operate → Direct joint drive**, select a finger, switch between position, velocity and effort, and advance a few ticks. Compare the target, actual angle and measured torque under **Inspect**. Try the same thing in contact. Use **Setup → Free play** in another scene to keep its geometry and remove the scripted commands and pushes. Gravity, posture and any selected feedback are live.
2. **Pick something up.** In **Reach · open · 0 cm**, pause at tick 12. Use the right hand, delay 84 ticks and closure 79%. In the private picture choose the upper third of the red patch, near pixel (313, 201) in the 448 × 280 exposure. Choose **Try lift**. Watch the fingers at tick 352 in **Work area** with **Contacts** on. Undo before the motion and try again a little to the side. A miss leaves the hand where the motors took it.
3. **Change a decision.** On the comparison page under **First-person control**, select a room and click a decision, then **Replay from this view**. In **Commands**, choose **Take over this body**. Previous motion and active holds survive. Future commands for that body stop. Other people's already queued commands continue. As with any edit after a seek, later recorded edits are discarded for everyone. Try **Release**, a new wrist target or individual finger drives. Save a copy of the attempt. A recording can be played again without the operator or the comparison page.
4. **Check the forces.** Under **Hands & gaze**, compare gripping a tray and sharing its weight. Step through the same exchange with an early release. Under **Balance & walking**, switch between the open and obstructed doorways. Under **Materials**, compare two vessels, seams or temperatures. The stills show a selected instant. The readings and replays let you check each rate separately.

**Space** plays and pauses. The arrow keys step. The lab stops requesting frames while idle. Hiding the tab pauses playback. One world tick is 1/60 s, even when the machine takes longer to compute it. For a long walk, the lab rebuilds the intervening ticks in batches. Cancel returns to the start.

## What can be controlled

[Joint map](../test-results/body/Physical.html#motors) lists the parent and child, local axes, rest angles, stops, motor caps and individual drive measurements. See the [original coordinate and force conventions](body.md#what-moves). The root floats freely. **All motors** under **Controller switches** can leave a body completely passive. The original **assisted** balance setting can apply external torque to the pelvis. Select joint feedback or delayed joint feedback to remove that aid. Turning balance off keeps ordinary posture unless you disable it too.

| Interface | What it supplies | What can go wrong |
| --- | --- | --- |
| Direct joint drive | Position in radians, rate in rad/s or torque in N·m, with timing and an optional lower cap. Direct commands override coordination on those axes. | A stop, gravity or another person can prevent the requested motion. |
| Wrist and grip | A two-link reach in the body frame, optional shoulder rotation, and coordinated closure. Pinch closes the index finger and thumb. | The elbow can strike the desk. The closure slider sets a target. Contact determines force. |
| Pixel | A surface point from the selected eye exposure plus a wrist offset. The projection helper uses stored depth for that pixel only. | An intervening arm or blind can be selected. A moving target leaves the old aim behind. |
| Try lift | Four ordinary requests to approach, descend, close and lift at offsets 0, 65, 119 and 162 ticks. They expire 375 ticks after launch. Undo cancels the batch. | No attachment, re-aim or success test. Delay, closure, hand and the selected pixel matter. |
| Walk, turn, sit and rise | A programmed trajectory and finite joint drives. Balance and the recovery step can be switched separately. | Foot slip, contact, a badly timed turn or a strong push can cause a fall. |

The [five-digit hand](../src/physical/hand.ts) has spread, base flexion and tip flexion on each digit. The thumb opposes the other four. Two coupled eye axes turn the gaze independently of the neck. Together they bring the original 38 drives to 66. These are simplified links, coupled eye movements and joint motors. There are no separate muscles, retinae or tendon forces. The [skin fit](../src/lab/pose.ts) follows the simulated links on the existing model. The clothes, face and hair are visual. A cord in the world has actual contacts. A sleeve in the art rig cannot hold a load.

The [skin checks](../tests/fit.test.ts) sample the model during lifts, a tray pass, a door push, walking and sitting. The lowest sampled shoe and toe positions stayed within 2 mm of the floor. In the sampled holds the visible fingertips approached within 3 mm of the load and the palm and cuff stayed clear. These tests sample vertices and instants. They cannot rule out clipping in other poses.

The axis check applies both signs of all three drive modes on fresh bodies at 90% and 108% stature, at 720 and 1,440 Hz. It checks torque, direction and cancellation through 2,496 pulses. The lab's **Joint map** shows the response of each axis. The grounded checks also put manual drives over live posture. The tests establish control authority. Human strength and comfortable ranges still need validation.

### Try a new controller without the viewer

Run this in the repository root with Node 24. The outer loop owns time. Give a trusted local controller the [operator interface](../src/physical/operator.ts) for one person. A separate process can receive copies of its readings and return requests through the same boundary. The controller can replace the [experimental policy](../src/operation/driver.ts) without changing the physical room or rig.

```sh
node --input-type=module - <<'NODE'
import { PhysicalWorld } from './src/physical/world.ts'
import { Senses } from './src/physical/senses.ts'
import { operator } from './src/physical/operator.ts'

const world = new PhysicalWorld({
  name: 'Finger control',
  people: [{ x: 0, z: 0, fingers: true, eyes: true, balance: 'delayed', senseDelay: 1 }],
})
try {
  const senses = new Senses(world)
  const hand = operator(world, senses, 0)
  const ticket = hand.send({
    kind: 'joint', joint: 'index_R', mode: 'position', value: 0.6,
    fade: 10, duration: 60,
  })
  if (ticket === null) throw Error('Command rejected')
  for (let i = 0; i < 40; i++) {
    world.step()
    senses.sample(world)
    const { tick, body } = hand.read()
    if (tick === 20) hand.cancel(ticket)
    if (tick === 20 || tick === 40) {
      const finger = body.joints.find(j => j.name === 'index_R')
      console.log(tick, body.tick, body.joints.length, finger.angle)
    }
  }
} finally {
  world.free()
}
NODE
```

Each line gives the current tick, the observation tick, the axis count and the index angle in radians. Here the lines were `20 19 66 0.6` and `40 39 66 -0.12`. The first ticket is zero, so check for `null` on rejection. Cancelling the direct drive lets the resting controller take over. A load can prevent the same finger from reaching its target.

For real eye images, supply the private camera to both `new Senses(world, undefined, camera)` and `senses.sample(world, camera)`. Pixel targeting also needs the corresponding projection history on the simulator side. The [lab](../src/lab/scene.ts) already pairs those. For seeking or saving a run, use [Playback](../src/lab/playback.ts) and its own command methods so that it records the edits. The example above deliberately has no graphics or replay history.

## Feedback and private evidence

- [Joint balance](body.md#balance-through-the-joints) reads exact internal estimates. [Delayed balance](../src/physical/feedback.ts) instead samples support at the soles or seat, pelvis up and spin, inertial speed, relative centre of mass, ankle motion and leg axes and anchors at 60 Hz. Positions are relative to the pelvis in world-aligned axes. Resolution is 1 mm, 0.001 for directions and 0.01 in SI units for rates. The history delays delivery by 0–12 ticks. These are still idealized estimates of the body's own state. No room coordinates, other person's joints or load identities are input. The joint servos still read exact positions and rates and use bias compensation at each solver substep.
- [Personal evidence](../src/physical/senses.ts) contains local joint motion and effort, head angular velocity, specific force and up, touch, impacts, audible events and the delivered eye image. Eyes expose every ten ticks with staggered phases and a two-tick delivery delay. The body samples every tick with the selected delay, normally one. Hearing has a separate one-tick delay. The spectator and the inspector never supply a view to the operator.
- [Touch](../src/physical/touch.ts) includes contact location and force. Detailed contacts add a local normal, shear, nominal pressure and relative tangential motion computed at the contact on both bodies. Skin temperature is available in heated scenes. Pressure uses an assumed patch area. In a light grip the optional slip response requires thumb and finger contact above 0.1 N and tangential speed above 15 mm/s. It increases closure toward 77% over four ticks. Opening, cancelling or disabling the motors clears the response. A direct finger drive takes priority.
- Replay records engine, initial world, commands, settings, feedback queues, grip state, stored heat, broken seams and sensory timing where applicable. The local review packages resolved motor requests only. Loading one runs the solver again. An ordinary saved lab recording also contains the current integration state and personal history. [Playback](../src/lab/playback.ts) checks those separately on import.

## What the operator was given

The [operator](../src/operation/driver.ts) runs in a second, offline browser context. It sees a personal packet and its own previous choices. The simulator runs during an eight-tick decision window. This is a fixed simulation-time latency, independent of how quickly JavaScript returns. The observer that scores the result can read geometry, contact pairs and the final state. Those values stay on the simulator side.

The operator is programmed. It looks for the largest region of a supplied colour, aims in its upper third, and estimates bearing from the camera and body posture. Joint and wrist control assume a nominal 1.09 m aim plane. Joint control calculates arm and finger targets outside the body. Wrist control sends coordinated reach and grip requests. Pixel control lets the simulator project a selected pixel using depth at the original exposure. The operator gets no depth buffer or object identifier. All three use the same walking and postural assistance. The route assumes room for a detour on the right. This experiment does not establish general room exploration or visual understanding.

### Moving the target

The operator sees the first packet at tick 12 and a second at 72. It submits at ticks 20 and 80. Both attempts launch at tick 96. In the corrected version a moved patch can cancel the old requests and supply a new aim. In the fixed version, or if the patch is hidden, the old commands remain. A slide of 3 or 6 cm occurs between decisions. The screen comparison includes a stationary trial with the same moving blind.

Across 72 attempts at two step sizes, the three controls lifted the stationary object. With the load displaced in view, fixed commands missed and the revised aim lifted it. Behind the blind both missed the displaced load. The visible packets first differed at tick 42. With the screen in place, the full input, including pixels, other senses and timing, matched the stationary control through all 80 ticks. Success requires 30 final ticks more than 10 cm above the start with opposing digit contacts. [Measurements](../test-results/body/control/reach-720.json) · [Finer steps](../test-results/body/control/reach-1440.json)

### Going around the desk

The operator starts metres away. The layouts vary the load, initial heading and furniture. Two additional combinations exercise transfer, including a west desk kept out of the initial tuning. Each policy uses all three arm interfaces. Commands start six ticks after submission. Scoring starts as soon as the first grasp is submitted, includes the next decision window and checks the exact final solver state against the browser recording. A lift requires 30 consecutive ticks with the thumb and a finger of the same hand pressing the object more than 10 cm above its original height. The placement score additionally requires an opening request, no premature loss, at least 10 cm of travel across the desk, and 30 final ticks within 5 mm of the final point, without a hand and with upward desk support. A loss means four consecutive unsupported ticks before the scheduled release, or a fall more than 4 cm below the initial height after the first lift.

The fixed walk ends after the turn toward the desk. The revision may take up to two extra steps using the latest image. A third version replaces three long walks along the aisle with four shorter ones, aims slightly farther into the visible patch and can open, retract and try once more from a fresh picture. It changes more than one variable. It cannot isolate the effect of stride length on grasp success.

| Approach | Placed at 720 Hz | Placed at 1,440 Hz | What failed |
| --- | --- | --- | --- |
| Fixed | 3 / 18 | 3 / 18 | The new bay was within reach. Other layouts needed a different approach. |
| Revised | 17 / 18 | 15 / 18 | The pixel reach missed the cylinder at 720 Hz. The walk to the cylinder ended in a fall before any grasp at 1,440 Hz. |
| Shorter walks and adjusted aim | 18 / 18 | 18 / 18 | No miss in these six layouts. None of these 36 trials exercised the retry. |

These deterministic comparisons cover six configurations. They cannot estimate success in an arbitrary new room. The counts include every attempt at both rates. All three interfaces placed the load at the reserved west desk with both the revised and shorter approaches. At 720 Hz in the original room, wrist control took 3,552 ticks (59.2 simulated seconds), lifted the load 144 mm and placed it 169 mm across the desk. The score includes the eight ticks while deciding whether to place it. [Fixed and revised](../test-results/body/control/rooms-720.json) · [Shorter walks](../test-results/body/control/steady-720.json)

### Recovering after a miss

The 12 **After a miss** trials deliberately start the same skill within reach. The first reach starts at tick 26, before the measured push at tick 36. At 294 the operator detects a lack of opposing finger contact. It opens, withdraws, chooses a point from the newly delivered picture at 437, and checks touch again at 719. It may place the object or stop. It gets no success message or current position from the simulator.

| Shift | 720 Hz | 1,440 Hz |
| --- | --- | --- |
| 3 cm | All three control modes lifted the object on retry. Two settled only 99 mm from the start. Pixel control placed the load 131 mm across. | All three placed the load. |
| 6 cm | Joint and wrist control missed again. Pixel control lifted it but dropped it at tick 886. | Joint and wrist control placed the load. Pixel control lifted it but dropped it at 885. |

Joint and wrist control share the same two-link arm calculation. In the 6 cm trial the patch at the second grasp appeared about four pixels higher at 1,440 Hz than at 720 Hz. The wrist target was 406 mm forward at the finer rate and 396 mm at the coarser one. The corresponding peak rises were 150 and 10 mm. The world, observation and next command can all diverge after a collision. This comparison does not isolate a solver error with identical actuator inputs.

A successful placement after a disturbed reach remains sensitive to the step size. The [720 Hz attempts](../test-results/body/control/retry-720.json) produced four lifts and one placement. The [1,440 Hz attempts](../test-results/body/control/retry-1440.json) produced six lifts and five placements. The actual displacement at the second aim can differ from the intended shift because the first reach can touch the load.

### Why the pixel placement failed

At tick 719 after the 6 cm shift, the default point (56.25% across, 88% down) fell on a sleeve in the delivered image. The pixel resolver did its job. The request at 720 Hz gave a wrist target at 1.426 m for the release. Opening the grip there dropped the load. In **After a miss · 6 cm**, choose **Pixel target** and switch between **One retry** and **Check landing point**. The ring shows the pixel selected in the same exposure.

The [extra check](../src/operation/surface.ts) compares normalized RGB colour with the same point in the image before the grasp. It searches horizontally by up to a fifth of the picture for a patch with a matching centre and at least 23 matches in a 5 × 5 grid. If none qualifies it sends no placement commands. It has no surface ID, sleeve detector or distance readout. A similar colour elsewhere, camera motion or changed lighting could fool it.

All four paired runs matched the original pictures and motor requests through the start of the placement decision. For the 6 cm shift the new point moved to 46.3% across at 720 Hz and 48.1% at 1,440 Hz. The 720 Hz release target came down to 1.175 m. Both attempts finished supported on the desk, 195 and 183 mm across. With the 3 cm shift the original point stayed clear and each final world matched the corresponding control exactly. The same check kept the original placement pixel on the 12 shorter-walk images from the six other layouts at both rates. These are image comparisons on existing recordings. [Additional runs at 720 Hz](../test-results/body/control/clear-720.json) · [1,440 Hz](../test-results/body/control/clear-1440.json)

## Which motions held up

### Balance and carrying

| Change | What happened |
| --- | --- |
| Reach, step and turn | With instant joint feedback the pelvis travelled 315 mm forward at both rates. With a one-tick delay it travelled 298 and 299 mm. At six ticks it travelled 327 and 301 mm. At 12 ticks it fell in both runs. |
| Six-tick chest push | With a one-tick delay the body caught a 220 N sideways and a 230 N forward push. A 300 N forward push knocked it down. These are forces applied to the model. |
| Sit and rise | The original joint controller tipped the pelvis over 132° and ended at 408–411 mm. The bench prevented it from crossing the fall threshold. The delayed mode includes a programmed forward weight transfer for rising. It ended at 977 mm. This improvement cannot be attributed to delay alone. |
| Walk 75 cm backwards in 2.75 seconds | Instant feedback stayed up. The one-tick controller recovered at 720 Hz and fell at 1,440 Hz. |
| Carry through an opening | With 75 ticks at rest between walks, the back edge of the cylinder cleared the moon gate by 411–413 mm and the block cleared the west doorway by 440–445 mm. The block drifted 41 mm during the fine-rate pause. An interrupted stride left the cylinder 19 and 6 mm short. The lattice and loss of power prevented passage. |

The [feedback readings](../test-results/body/feedback.json) flag a fall when pelvis height drops below 0.4 m times stature. The review also marks a tip past horizontal. The [crossing readings](../test-results/body/passage.json) measure the whole load relative to the opening, including the trailing edge. A scripted stop does not freeze the underlying motion.

### Hands and gaze

[The matched-hand study](../test-results/body/hands.json) gives grouped pads and five digits the same normalized closure, gaze, wrist path, approach time and load. Both have independent gaze and joint balance. The finger version has 15 axes per hand, the grouped version two. The controller maps closure into targets appropriate to each hand. The separate pinch test uses an index finger and thumb command that the grouped hand lacks.

| Object and approach | Minimum rise over ticks 247–276, grouped / five digits | Estimated work on right digits through tick 315, grouped / five digits |
| --- | --- | --- |
| Block, extended | 176 / 175 mm | 0.076 / 0.283 J |
| Same block, wrist raised close first | 176 / 175 mm | 0.062 / 0.121 J |
| Brush | 176 / 175 mm | 0.029 / 0.180 J |
| Two sticks | Both 147 / both 145 mm | 0.191 / 0.749 J |
| Cylinder, 180 g | 178 / 177 mm | 0.158 / 0.500 J |
| Cylinder, 2.5 kg | 161 / 160 mm | 0.896 / 0.852 J |
| Cylinder, 11 kg | 0 / 0 mm | 1.055 / 2.749 J |

The table uses a 720 Hz base. The extended approach struck the desk with a peak of 106 N on a grouped pad and 113 N on a finger. With the first wrist target brought 10 cm closer, neither touched the desk during those first 90 ticks, at either rate. Both models lifted the ordinary items and failed to lift the 11 kg overload. Independent fingers add options for where and how to make contact. They did not make these coordinated lifts stronger. The work estimate sums absolute motor torque times joint speed at 60 Hz. It can miss impacts and excludes static effort and metabolic cost.

- **Pick up and turn.** At 720 Hz, a fingertip pinch sustained a rise of 185 mm for half a second. The wrist turned a loose brush about 25°. A hand raised two separate sticks by 153 mm each. These are simple grasps. The two sticks have no fixture connecting them.
- **Reach.** At 93% stature the extended reach caught the desk and left its load down. Raising the hand first brought the load 163 mm up. On the high shelf, changing the elbow path reduced lateral wrist error from 290 to 16 mm. The hand moved a 210 g block 50 mm. The other hand of a shorter body moved a cylinder 57 mm. Moving it 20 cm farther put it out of reach.
- **Feel a slip.** A 7 N downward pull starts at tick 245 with the grasp out of view. Slip is sampled at 246. At tick 300 the fixed grip has lost the cylinder. With a one-tick delay the response starts at 247 and the cylinder is still 173 mm up at 720 Hz. A three-tick delay still works. Six ticks is too late. The impact can be heard before the slowest tactile signal.
- **Share weight.** Four hands opposing the two rails can still leave one person pressing down. In the [matched exchange](../test-results/body/sharing.json), raising the receiving wrists by 8 mm changed the average upward force on that side from −0.245 N to 4.717 N. Both sides supplied over a fifth of the weight through opposing digits for all 80 ticks from 230 to 309 with the payload still on the tray, including with the heavier block. Opening early cut that interval to 36 ticks and the tray hit the desk.
- **Look aside.** Between ticks 65 and 137, eye yaw changed by 58.4° while the head turned just 0.024°. The full sweep covered 62.4°. The visual test compares a colour change in view and behind a physical occluder. The spectator can change position and display colliders independently.

### Materials

| Model | Evidence and limits |
| --- | --- |
| [Cord](../src/physical/cord.ts) | Seventeen rounded links bend over a movable peg. In the centred 720 Hz trial the midpoint ended 309 mm above the mean of the ends. The sliding peg moved 68 mm. A rigid version stayed straight. The off-centre cord fell. This is a linked line with a bending limit, with no woven cloth. |
| [Seam](../src/physical/bonds.ts) | A connection between parts of a load yields when the translational reaction exceeds its limit. It broke during lifting at tick 210, on landing at 337, and on the square base at 182 in the 720 Hz tests. Reinforcement held. The potential seam must be specified ahead of time. It never connects a hand to a prop. |
| [Contact heat](../src/physical/thermal.ts) | Finite reservoirs exchange energy through contact on tick boundaries. Skin starts at 32 °C, with nominal capacity 2 J/K and conductance 1.2 W/K per cm². The fingertip patch is 1 cm² and other patches are 10 cm² at ordinary stature. A [programmed preference](../src/content/temperature.ts) to open at 40 °C gave release ticks 250 and 247 for a 56 °C cylinder and block. The insulating surfaces stayed near 32.8 °C on the skin. Replays keep the recorded releases even after edits. The model excludes injury and heat exchange with air. |
| [Liquid](../src/physical/fluid.ts) | The hand pushes on a lever. The hinged vessel, moving receiver and liquid exchange forces. Pressure, short-range repulsion, cohesion and damping use symmetric pairs. Each lens draws up to five [connected surfaces](../src/lab/water.ts) over nearby samples. Detached droplets and additional or widely dispersed groups appear as separate beads. Only the samples carry mass. There is no validated model for thin sheets, wetting or turbulence. |

#### How much went into the bowl?

The 27-sample and 64-sample pours have the same initial centre of mass, volume and liquid mass of 373.248 g. Only the sample spacing changes, from 24 to 18 mm. The measurement counts centres inside the actual moving receiver after 205 ticks.

| Receiver | 27 samples at 720 / 1,440 Hz | 64 samples at 720 / 1,440 Hz |
| --- | --- | --- |
| Wide | 373.248 / 373.248 g | 373.248 / 373.248 g |
| Small | 82.944 / 124.416 g | 52.488 / 99.144 g |

Keeping the cup level or shifting the receiver aside caught zero in the 27-sample controls. The small bowl consistently spills, but the estimated amount depends on resolution. The [raw measurements](../test-results/body/physical.json) include the peak adaptive rate, contact force, motor use and height changes. Base rates are minimum solver rates. A fast impact can trigger extra substeps.

## Performance

**Use 720 Hz to compare with the recordings.** For live practice involving several people, 480 Hz is an option under **Setup**. It kept up on average with five detailed people in this test. Changing the base rate can change where a grip lands or whether it holds. Never change it mid-comparison to maintain frame rate.

The [benchmark](../tests/body-performance.mjs) ran locally on an Apple M4 in Chromium 148 via ANGLE Metal. Jobs ran separately at low CPU priority on AC power. Each case used the same [palace workload](../src/content/workload.ts). One, five or ten people supported loose cylinders on trays, stepped out and started back. The detailed bodies also turned their eyes. After warmup the test drew 150 frames at 1920 × 1080 over 300 ticks. Each person received 30 private images at 448 × 280. The test counts actual draws, checks contact and load height and records frame intervals. No model calls were made.

| Model and base rate | 1 person, fps | 5 wide, fps | 10 wide, fps | Follow 1 of 5, fps | Follow, 95th percentile interval | Follow, simulated / wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [38 axes, pelvis aid, 720 Hz](../test-results/body/performance.json) | 120.0 | 37.7 | 17.9 | 38.3 | 33.4 ms | 1.28× |
| [38 axes, joint balance, 720 Hz](../test-results/body/performance-joints.json) | 120.0 | 36.1 | 17.1 | 36.0 | 33.5 ms | 1.20× |
| [66 axes, delayed feedback, 720 Hz](../test-results/body/performance-detailed.json) | 101.1 | 23.0 | 11.1 | 23.1 | 50.3 ms | 0.77× |
| [66 axes, delayed feedback, 480 Hz](../test-results/body/performance-detailed-480.json) | 120.0 | 30.3 | 14.7 | 30.5 | 41.7 ms | 1.02× |

At 720 Hz the detailed follow view used 32.65 ms for two physics ticks, 7.64 ms for eyes, 0.92 ms for other playback and 1.93 ms to submit the spectator draw on average. The budget for 30 fps is 33.33 ms. In a [separate profile](../test-results/physical/profile/performance-detailed.json), removing both graphics and the personal packets still cost 16.11 ms per tick. The physical state matched. Repeating the instrumented run with all cameras also reproduced the personal history. A paused interval of 753 ms generated zero ticks, new images or draws.

The full body at 720 Hz falls short of real time for five people. Ten are slower than real time in every configuration. At 480 Hz some frames still exceed budget with five. These are short runs with the same skin and repeated tray task. They do not predict sustained performance with different characters, cloth or concurrent inference. To improve speed, first measure contact solving separately from reading out forces, then test overlapping camera readback with the existing sensory delay. Keep the same inputs, contact results, private images and delivery ticks for any claimed optimization.

## Reproduce the checks

Use Node 24 and the pinned dependencies from the [setup instructions](../README.md#local-development-and-verification). Start in the repository root. No account, Python model host, training job or network connection is needed after installing the dependencies and Chromium. Files under `test-results/body` are local outputs. Keep the entire `test-results/body` folder together when moving the full review, including its raw measurement files. `Body.html` alone works for free play.

### Short path

```sh
npm run body
npm run test:physical
```

The first command builds the lab and embeds available examples. The second runs the offline parity, manual control, occlusion and fit checks. For the complete automated suite run `npm test`, `npm run test:body`, `npm run build` and the [gallery checks](../README.md#local-development-and-verification) separately. The original [apple room](../room/README.md) is checked by `node tests/room.mjs`.

### Rebuild the evidence

This is optional. The long walks integrate thousands of ticks each, including contact and camera exposures, and run a second time without graphics for verification. On a laptop run **one command at a time**. Adding `nice -n 15` before a command on macOS lowers CPU scheduling priority. It does not cap GPU load. A single new walk can be requested with `npm run body:room -- --resume --limit=1`. Use the same flags again to continue, or omit `--limit` to finish that set. The short runs and long walks are separate.

| Command after building the lab | Local output or check |
| --- | --- |
| `npm run body:axes` | `axes.json` with every pulse, both statures, two models and two rates |
| `npm run body:hands` | `hands.json` with seven matched comparisons of two hand models at both rates |
| `npm run body:feedback` | `feedback.json` with 36 push, motion and delay checks |
| `npm run body:passage` and `npm run body:sharing` | `passage.json` and `sharing.json` with carrying, release and interruption |
| `npm run body:physical -- --resume` | `physical.json` with paired manipulation, material and vision trials. Add `--limit=2` for two new rows |
| `npm run body:reach` and `npm run body:reach -- --fine` | Close-range comparison with and without a blind |
| `npm run body:room -- --resume` and `npm run body:room -- --resume --fine` | Fixed and revised walks at 720 and 1,440 Hz |
| `npm run body:room -- --resume --steady` and `npm run body:room -- --resume --steady --fine` | Shorter walks and one possible retry at each rate |
| `npm run body:room -- --retry --resume` and `npm run body:room -- --retry --resume --fine` | Grasp already in motion before a 3 or 6 cm shift, one possible retry and a placement attempt |
| `npm run body:room -- --clear --resume` and `npm run body:room -- --clear --resume --fine` | Additional pixel attempts checking the landing point against the earlier image |
| `npm run body:room -- --audit` | Optional headless check of saved walks. Add the corresponding `--fine`, `--retry`, `--clear` or `--steady` flags to select a set. It grades every tick starting with the first grasp request and reuses only identical approaches |
| `npm run body:measure -- --resume` then `npm run body:report` | Original control runs and `Review.html`. Use `--available` instead of `--resume` to collect complete pairs without simulation |
| `npm run body:balance` | Earlier balance measurements and `Balance.html` |
| `npm run body:plates -- --resume` | Review stills from the spectator at 720 Hz. Add `--limit=1` for one new still |
| `npm run benchmark:body` | Loaded trays with the original balance aid |
| `npm run benchmark:body -- --joints` | Repeat with joint balance |
| `npm run benchmark:body -- --detailed` | Repeat with full digits, eyes, delayed balance and slip response |
| `npm run benchmark:body -- --detailed --rate=480` | Optional lower base rate using the same workload, renderer and eye cadence |
| `npm run benchmark:body -- --detailed --profile` | Separate five-person follow run for phase timings, idle and physics-only replay |
| `npm run body:review` then `npm run test:review` | Assemble the comparison and embed the motor recordings in the lab. Check the local links, private image, final physical state and takeover |
| `npm run body:reel` | Optional silent walkthrough from the local recordings. Requires FFmpeg with libx264. `-- --preview` exports three stills per shot instead |

Room and still capture cache the built lab separately from its optional recording library. The room cache also checks the controller sources, solver version, recording file and decision pictures. Keep the same executable and options while resuming a batch. Changed executable code or experiment sources invalidate those caches. A partial rerun then starts a new summary. Keep a copy of earlier results if you need a comparison. The physical study runner checks the study inputs and solver sources. Results from an incomplete batch are useful individually. Generate the complete comparison only after the sets above are present.

### Follow the implementation

- [Fixtures and studies](../src/content/balance.ts) choose the rooms, participants, demonstrations and disturbances. [PhysicalWorld](../src/physical/world.ts) steps MuJoCo. [Senses](../src/physical/senses.ts) samples a participant. [Playback](../src/lab/playback.ts) applies recorded choices and reconstructs history.
- [Visual evidence](../src/operation/vision.ts), [walking choices](../src/operation/around.ts) and [reach choices](../src/operation/reach.ts) are replaceable. [The driver](../src/operation/driver.ts) consumes the personal packet. [The recorder](../scripts/body-control.mjs) passes the packet between the offline contexts. [The scorer](../scripts/body-placement.mjs) stays outside the operator.
- For the small, graphics-free entry point see [Run a physical fixture](body.md#run-a-physical-fixture-without-graphics). A headless world has no vision unless a renderer or recorded camera is supplied.
