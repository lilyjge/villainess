# A human body for the physical lab

[Open the lab](../test-results/body/Body.html) · [Watch eleven movements](../test-results/anatomy/Movement.mp4) · [Hands and wrists](../character/views/Practice-hands.jpg) · [Full figure](../character/views/Practice-turn.jpg)

Run `npm run body` from the repository root to build the self-contained lab. **Human anatomy** opens paused with an empty command log. It needs no story, planner or model call. One person stands under gravity with bounded joint motors holding a relaxed posture. The pelvis can translate and rotate freely. The floor supplies the support.

## What to look for

1. **Thumb to index → Try motion.** Compare the whole figure and the magnified hand. Turn the close-up, switch sides, then compare **Figure**, **Contacts** and **Colliders**. The two pads meet because their surfaces touch. You can move each joint separately.
2. **Reset body → Extend · fingers free.** Switch to **Flex · fingers free**. The fingers curl and open even though their motors are off. Select **Middle finger** to check the measured angles. **Release** removes active effort in the selected region. **Neutral** re-engages its rest targets.
3. **Curl together** and **Curl, then fold thumb**. Reset between trials. The final requests are identical. With an early thumb, the index tip encounters the thumb. With a 16-tick delay, the index reaches the palm first. See [the contact check](../tests/anatomy-lab.test.ts).
4. Try **Raise both arms**, **Turn head & eyes**, **Rotate trunk**, **Bend knees** and **Lift individual toes** from rest. **Motors off** also releases the trunk and legs. The person falls. **Reset body** restores the starting state.
5. To put these bodies into a furnished room, select a study and choose **Setup → Adult anatomy**. That removes the recorded movements and disturbances. **Scene** shows obstacles, other people and objects. **Studio** isolates the selected body. **Eyes only** shows its delayed personal view.

The slider asks for a position in degrees. The marker reports what the joint reached. Torque, gravity, joint coupling and collisions can keep the two apart. The examples in [exercises.ts](../src/lab/exercises.ts) issue ordinary joint requests. A lab hold lasts up to 36,000 ticks (10 minutes of simulated time). The [earlier controller studies](physical.md) keep their original rigs and commands, including their walking and grasping experiments.

## Drive a joint

Run this from the root with Node 24. The host advances the world and samples the senses once per tick. A future controller can receive just `me`. This graphics-free example reads the body. The browser also supplies eye images.

```sh
node --input-type=module <<'JS'
import { adult } from './src/physical/human/body.ts'
import { PhysicalWorld } from './src/physical/world.ts'
import { Senses } from './src/physical/senses.ts'
import { operator } from './src/physical/operator.ts'

const world = new PhysicalWorld({ name: 'One wrist', people: [adult()] })
try {
  const senses = new Senses(world)
  const me = operator(world, senses, 0)
  const joint = 'wrist_L'
  console.log(me.joints().find(axis => axis.name === joint))
  const ticket = me.send({
    kind: 'joint', joint, mode: 'position',
    value: -Math.PI / 6, fade: 36, duration: 120, cap: 6,
  })
  if (ticket === null) throw Error('Rejected request')
  for (let i = 0; i < 60; i++) {
    world.step()
    senses.sample(world)
  }
  const { body } = me.read()
  console.log(body.tick, body.joints.find(axis => axis.name === joint))
  me.cancel(ticket)
} finally {
  world.free()
}
JS
```

At the default settings the example prints the left wrist definition and a sample from tick 59. The request was −30°. The reported angle was −0.521 rad (−29.85°).

- `me.joints()` returns copies of the local joint map. For a child with several axes, apply the parent-to-child offset once, then the rotations in listed order. In the neutral frame, +X is left, +Y is up and +Z is forward. Offsets use metres. Joint directions are unit vectors. Names ending in `_L` and `_R` are the person's own left and right. There are no world poses, handles or other people's joints.
- `me.send(input, delay)` returns a local ticket, starting at **0**, or `null` on rejection. Timing uses 60 ticks per simulated second. A later direct request takes priority over an earlier one on the same axis. When it expires or is cancelled the previous active request or posture applies. `me.cancel(ticket)` cancels one request.
- Joint modes are `position` in radians, `velocity` in radians per second and `effort` in N·m. Optional `cap` limits active torque and `fade` sets the ramp length in ticks. Position and velocity use immediate joint feedback and bias compensation within motor limits. Zero effort releases that axis. Zero velocity actively brakes it.
- `{kind: 'off', system: 'posture', duration: 120}` releases axes without a manual request. Use `'motors'` to silence every motor for that period. Gravity, damping, passive moments, contacts and external loads continue. Speech produces sound. The available actions exclude assisted reach, pixel aim, grip, gait and balance recovery.
- `me.read()` includes a timestamp on each available sense. Body samples normally arrive a tick later and include joint angle, speed, motor effort, head motion, local impacts and touch. Touch reports normal load, approximate pressure, shear and slip. A nominal area converts force to kPa. It is a coarse estimate. See [touch.ts](../src/physical/touch.ts). Hearing has a one-tick delay. The browser takes a private image every ten ticks and delivers it two ticks later. See [senses.ts](../src/physical/senses.ts).

## Physical model

The [default body](../src/physical/human/body.ts) has 84 moving links including the free pelvis and a paired gaze link. Its 126 motor axes are separate from the six degrees of freedom at the base. An axis represents an available mechanical motion. Independent control in software makes no claim that a person can voluntarily isolate each one.

| Area | Axes | What moves |
| --- | ---: | --- |
| Trunk | 6 | Lumbar and thoracic bend, side bend and turn |
| Neck and gaze | 8 | Lower and upper neck in three directions each, plus shared eye yaw and pitch |
| Shoulder girdle and arm | 9 per side | Clavicle, scapula, upper arm, elbow and forearm rotation |
| [Wrist and hand](../src/physical/human/hand.ts) | 26 per side | Two wrist bends, two mobile outer metacarpals, four axes on each long finger and six on the thumb |
| [Hip to ankle](../src/physical/human/leg.ts) | 7 per side | Three hip axes, knee bend and tibial rotation, ankle bend and inversion |
| Foot | 14 per side | Two joints on the big toe and three on each smaller toe |

The default mass is 60 kg. The top of the head collider is about 1.66 m above the floor in the starting stance. The [mass allocation](../src/physical/human/segments.ts) normalizes the rounded adult female segment fractions in [de Leva's correction](https://pubmed.ncbi.nlm.nih.gov/8872282/) and the [published table](https://www.cs.toronto.edu/~mbrubake/projects/PhDThesis.pdf#page=54). A hand including the digits is about 336 g. Changing `scale` preserves proportions and scales mass with volume.

The upper arm, forearm, thigh and shin use explicit centers of mass and moments of inertia from joint spacing. The fractions come from the joint-center rows in [de Leva's segment data](https://holmeslab.ca/csb-scb/Archives/Zatsiorsky-deLeva.pdf#page=1), also listed in [FreeMoCap's parameter table](https://github.com/freemocap/freemocap/blob/main/freemocap/core/kinematics/inertial/anthropometry.py). The thigh center is 36.12% of the way from hip to knee. Moving a collision capsule on these four links leaves the inertial properties intact. Remaining body segments use approximate mass distributions. Reflected motor inertia is also an estimate.

The [load check](../tests/anatomy.test.ts) extends both arms straight forward with the thumbs up. At the default scale, countering gravity alone takes about 7.77 N·m at the shoulder, 1.95 N·m at the elbow and 0.23 N·m in the wrist's radial direction. The test compares the solver with a moment-arm calculation at three scales before sending a motor command.

The [practice figure](../character/README.md#practice-figure-for-the-physical-lab) uses the same joint locations as the physics model. Its mesh, clothing, hair and nails are visual. The [skin checks](../tests/practice.test.ts) measure distances from the solved contacts to deformed triangles. At each tested opposition and finger curl, both skin surfaces must be within 1 mm of the contact. Against an external sphere and cube the index pads must be within 0.5 mm. Both hands came within about 0.21 mm at ticks 44, 50 and 60 of the press. The face retains the gallery's stylized design.

## How close is it to a person?

This is a reduced mechanical model of one adult. Use the numbers below to judge specific behaviors. They do not establish clinical accuracy or predict a particular person's strength.

### Hands and wrists

The [DLR hand model](https://elib.dlr.de/76346/1/ICRA2012_2075.pdf) informed the oblique axes, distinct thumb base and mobile outer palm. Each long finger has spread and flexion at the knuckle (MCP), flexion at its middle joint (PIP) and flexion at its tip joint (DIP). The thumb can oppose, abduct and flex at the base (CMC), bend and spread at the knuckle and bend at its end (IP). A [hand kinematics study and range table](https://www.frontiersin.org/journals/virtual-reality/articles/10.3389/frvir.2021.663618/full) informed the narrowing of spread as the fingers curl. Coupling is compliant. A blocked joint can still react against the others.

The wrist can extend 65°, flex 75°, deviate toward the thumb 20° and toward the little finger 36° in isolation. Simultaneous bends share an asymmetric elliptical limit. The forearm can rotate separately. These are design bounds informed by [Plate I](https://www.govinfo.gov/content/pkg/CFR-2022-title38-vol1/pdf/CFR-2022-title38-vol1-part4-subpartB-subjectgroup-id644.pdf#page=8) and a [study of functional wrist motion](https://pubmed.ncbi.nlm.nih.gov/1861019/). A loaded wrist can deflect against a soft stop.

**Passive finger motion.** With finger motors silent, extending the wrist tensions the paths across the palm. They bend the fingers and exert an opposing moment on the wrist. These paths were tuned using the means from [a study of passive finger movement during wrist motion](https://mayoclinic.elsevierpure.com/en/publications/movement-of-finger-joints-induced-by-synergistic-wrist-motion/). The comparison below measures calibration, so it cannot serve as independent validation.

| Wrist request | Mean MCP bend | Mean PIP bend | Mean DIP bend |
| --- | ---: | ---: | ---: |
| 60° flexion, study | 27° | 19° | 12° |
| 60° flexion, simulator | 25.4° | 18.2° | 11.8° |
| 60° extension, study | 63° | 70° | 31° |
| 60° extension, simulator | 62.3° | 67.0° | 30.8° |

For each simulator row, start fresh, hold the elbow at 82° with 19° upper-arm abduction and send zero effort to the 24 left palm and digit axes. Ramp the arm and wrist over 52 ticks and average the four long fingers at tick 90. The extension request reached 59.3°. The [automated check](../tests/coupling.test.ts) also reverses the wrist in the same run with both hands released.

**Contact.** In a separate [blocked finger check](../tests/anatomy-lab.test.ts), a fixed sphere 9 mm across stopped a 46° index knuckle request at 40.3°. A cube of the same width stopped it at 39.5°. The normal loads reported after 60 ticks ranged from 9.132 to 9.139 N for the sphere and 11.322 to 11.326 N for the cube at 480, 720 and 1,440 Hz base rates. Cancelling the requests removed contact. This measures repeatability for these surfaces, without an attachment or a grasp command.

### Beyond the hands

- [Segmented shoulder motion](https://pubmed.ncbi.nlm.nih.gov/19995681/) informed separate clavicle and scapula axes. The arm raises by combining these with upper-arm movement. Elbow flexion and pronation have distinct axes. A sideways reach can stop against the chest.
- As a scale check, the [CDC range-of-motion study](https://archive.cdc.gov/www_cdc_gov/ncbddd/jointrom/index.html) reports mean elbow, hip and knee flexion of 150°, 133.8° and 141.9° for women aged 20–44. The corresponding isolated upper limits here are 146°, 126° and 141°. Population means cannot define hard stops. The motor strengths and the speed at which torque falls off are estimates. [Measured arm strength varies between people](https://nmbl.stanford.edu/publications/pdf/Holzbaur2007.pdf).
- [Passive leg mechanics](https://pubmed.ncbi.nlm.nih.gov/17359981/) informed elastic tension across the hip and knee and across the knee and ankle. Straightening the knee restricts hip flexion and shin rotation. With the knee bent to 130°, the thigh clears the abdomen at 120° hip flexion. Flexing the trunk as well brings them into contact. The feet support a shallow knee bend without a fixed base.
- When a side limit moves with flexion, the [passive moments](../src/physical/human/limits.ts) act on both axes. The [closed path test](../tests/coupling.test.ts) samples both directions around six joint combinations. Each returns less than 0.00005 J in absolute net work at zero speed and dissipates energy at finite speed. This isolates the passive forces from time integration, motors and impacts.
- The [browser test](../tests/body-anatomy.mjs) raises an arm while a second person speaks. With words and timing fixed, changing a tile's color affects only the image. Behind a screen the complete sensory packets match including pixels, available actions and timestamps. Inspect the [visible trial](../test-results/anatomy/Visible.png) and [screened trial](../test-results/anatomy/Screen.png).

## Repeat the checks

Use Node 24 and the repository dependencies. The viewer checks use the local Playwright Chromium installation. Run one command at a time.

| Command | Result |
| --- | --- |
| `npm test` | Headless physics, contacts, operator, skin, playback and existing project tests |
| `npm run body` | Self-contained `test-results/body/Body.html` |
| `npm run test:anatomy` | Lab controls, evidence, replay, mobile layout and local review images |
| `npm run body:motion -- --stills` | One endpoint image for each movement |
| `npm run body:motion` | Silent 1280 × 800, 30 fps movie using the solved poses and FFmpeg |
| `npm run benchmark:anatomy` | Short 1080p [performance report](../test-results/anatomy/performance.json) |
| `npm run test:body`, then `npm run test:physical` | Compatibility with the earlier labs |
| `npm run test:review` | Historical links and replay when the [local archive](physical.md#rebuild-the-evidence) is present |

The normal physics rate is 720 Hz with adaptive substeps and a 60 Hz world clock. The adult body requires at least 480 Hz at the default scale. The small finger joints became unstable at 240 Hz. On a laptop the lab can stay paused while you inspect the current state.

On this Apple M4 with Chromium and Metal, [one bounded test](../tests/anatomy-performance.mjs) drew 30 scene frames over 60 simulated ticks. Each person moved an arm and fingers and received six 448 × 280 private exposures during the timed interval. Each row ran separately, using the same practice rig.

| People | Wall time for 1 simulated second | Solver | Private eyes | Draw throughput |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 250 ms | 110 ms | 35 ms | 120.2 fps |
| 5 | 778 ms | 522 ms | 195 ms | 38.6 fps |
| 10 | 1,585 ms | 1,022 ms | 468 ms | 18.9 fps |

This measures a short burst. Ten bodies missed real time, and five still need sustained tests during contact and with distinct characters. The interactive lab stops advancing while paused.

## Remaining limits

- Rigid links approximate bones and tissue with capsules, spheres, friction and compliant contacts. Skin can crease, compress or intersect differently from the colliders in a deep bend. The fit checks cover selected poses. Clothes and hair cannot catch on furniture here.
- Two spine regions represent many vertebrae. The shoulder blade has a simplified path. The knee has a fixed flexion axis and limited twist. The foot has a rigid midfoot, no sideways toe spread and separate bending joints. Both eyes turn together. Speech remains a sound event.
- Passive moments approximate groups of tissues. There are no individual muscles, fatigue, injury, breathing cycle or reflexes. At high load soft limits can yield. Some motor requests are easier to isolate than voluntary human movements.
- The next decision is how to operate this body. The [plan](../PLAN.md#physical-simulation-plan) keeps task controllers, apple pickup, consciousness and the numbered story work on hold.
