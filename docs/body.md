# Whole-body physics in the palace

The lab opens on [Human anatomy](anatomy.md). For the previous controller comparison see [Operating the physical world](physical.md) and the [physical review](../test-results/body/Physical.html). This page describes the original grouped hands and joint balance experiments. Their controls and recordings remain available alongside the detailed hands, independent gaze, delayed feedback and material studies.

[Open the lab](../test-results/body/Body.html) · [Compare balance](../test-results/body/Balance.html) · [Watch the original film](../test-results/body/motion.mp4) · [Explore the original measurements](../test-results/body/Review.html)

Choose **Pass a loaded tray** to start the handoff. The tray and the cylinder on top are two free bodies. Pause at tick 201 and select **Colliders**. Four hands have made contact with the side rails. Step ahead to see the first person open her hands. Try **Early release** with the same geometry. There is no handoff event that changes an owner. The evidence for support comes from forces on the objects.

The lab starts paused. It stops requesting frames when idle. Hiding the tab pauses interactive playback until you choose **Play** again. The [original gallery](../README.md#physical-free-play) and [one-hinge comparison](contact.md) remain available. No story, hosted decisions, training, or login are needed.

## Reproduce the review

For a fresh checkout, use Node 24 with `npm ci`. Existing files above open without a build. For the visual checks install Playwright Chromium with `npx playwright install chromium`. Run from the repository root.

```sh
npm run body
```

The following are independent checks and optional exports. They can be expensive. Run them individually. The default test command limits concurrent test files to two.

```sh
npm test
npm run test:body
npm run body:balance
node tests/body-balance.mjs
npm run body:measure
node tests/body-report.mjs
npm run body:film
npm run benchmark:body
npm run benchmark:body -- --joints
```

- `npm run body` builds a self-contained WebGL 2 page with the solver, day rig, textures and licenses embedded. Open the local file directly. Everything generated here goes under the ignored `test-results/body/` directory.
- `npm run body:balance` runs nine studies at two rates and writes [Balance.html](../test-results/body/Balance.html) plus [balance.json](../test-results/body/balance.json). Keep the page next to Body.html. Change the metric or rate, pick a point on the plot and open the corresponding body. **Watch in lab** starts at tick zero. Press Space to play. Run `node scripts/body-balance-report.mjs` to redraw the plots from that JSON.
- `npm run body:measure` takes several minutes without graphics. Each rate gets the generated MuJoCo model, a trace and two JSON replay points under [measurements](../test-results/body/measurements/). The model describes the initial mechanism. Use the recorded initial state and timed inputs with the [stepper](../src/physical/world.ts) to reproduce the motion. The XML alone has no operator.
- After an interruption, `npm run body:measure -- --available` recovers only complete rate pairs from disk without stepping the simulation. It checks the initial state, model XML, clock, bookmark settings and solver file timestamps. `npm run body:measure -- --resume` also simulates the missing runs. The plain command makes fresh recordings.
- `npm run body:report` rebuilds the charts from those traces. Use **Show differences** to cycle through the failed comparisons. Click or drag on the chart, then choose **Inspect** for either rate to open that tick in the lab. CSV exports the selected quantity for both runs. The page embeds its data. Keep the files together for links to the film, lab, models and recordings.
- Exporting the film needs FFmpeg with libx264. It is silent, runs for 81.27 seconds and includes real-time and slowed views. Paired shots use the same scene time. The numbers come from the simulated bodies. The second shot shows simultaneous contact. The receiver initially presses down, as the signed measurements below show.
- Run the benchmark by itself. It uses the Mac's GPU via Chromium and records every frame interval in [performance.json](../test-results/body/performance.json) or [performance-joints.json](../test-results/body/performance-joints.json). The [gallery checks](../README.md#local-development-and-verification) and `npm run physics` followed by `node tests/bench.mjs` exercise the earlier paths separately.

## Operate the lab

**Space** plays or pauses. The left and right arrows step one tick. Drag to orbit, right-drag to pan, scroll to zoom. Try **Hands**, **Portrait**, **Follow**, **Overhead** and **Courtyard**. **Eyes only** hides the spectator. Each body has its own camera, timed inputs and readings.

**Silk** shows the fitted skin. **Contacts** adds wireframes and marks points with normal force above 0.005 N in red. Amber marks impacts that ended before the tick boundary. **Colliders** shows the physical room and opposing force arrows above 1 N. Length follows the square root of force. Use **Inspect** for numerical values, joint axes and limits, active drives, free pelvis motion, surface reactions, loads and passive mechanisms. The **Commands** tab includes scheduled requests and cancellations.

### Try a lift from rest

Select **Free play** and stay paused at tick 0. Leave Hold at 300 ticks, Ease in at 35 and Force at 70%. Choose **Look** with 40° down, then choose **Both** hands. Queue these requests by changing Delay before clicking each button. A single X value is mirrored for the two wrists.

| Delay in ticks | Request | X, Y, Z in body metres |
| ---: | --- | --- |
| 0 | Reach by coordinates | −0.17, 1.28, 0.28 |
| 60 | Reach by coordinates | −0.17, 1.12, 0.39 |
| 120 | Grip | |
| 180 | Reach by coordinates | −0.17, 1.31, 0.39 |
| 260 | Release | |

Reset Delay to 0 and press Play. At tick 245 the cylinder and block have risen by about 189 and 188 mm. At tick 340 both are back on the desk. The [offline test](../tests/body.mjs) performs these clicks, starting with an empty command list. Choose one hand instead to try a different release time.

**Setup** restarts the study. It can change the first loose object's total mass (including its compound parts), its friction, floor friction, the first person's stature and any preset grip strength for that person. You can also change the base rate and disable refinement or switch between current and earlier friction settings. **Save** before changing the setup if you want to keep manual edits.

**Push** is an external experiment. Set force in newtons and duration in ticks. Drag from the desired surface along the intended direction in the spectator's screen plane. The starting point sets the lever arm, and drag distance has no effect on magnitude. The first collider on the ray wins, including a solid wall. The force direction stays fixed in world space while the material point rotates with the body. Orbit for a different axis. Cancel in **Commands** to stop the remaining push. The occupant has no such tool.

## What moves

The lab uses the official single-threaded [MuJoCo WebAssembly package](https://www.npmjs.com/package/@mujoco/mujoco), pinned at 4.2.0, for forward dynamics, inertia, collision detection, friction, constraints, ray queries and inertial sensors. The [MuJoCo humanoid](https://github.com/google-deepmind/mujoco/blob/main/model/humanoid/humanoid.xml) is a reference for articulated modelling. The [body dimensions, limits and motors](../src/physical/anatomy.ts) are specific to this rig. The lab reuses the palace [room](../src/content/shell.ts), [collider builder](../src/world/solids.ts), Three.js stage and skeleton, [eye renderer](../src/perception/eyes.ts) and local speech and masking code. The [studies](../src/content/physical.ts) contain the layouts and input sequences.

World coordinates use metres, kilograms, seconds and radians. +Y is up. At zero yaw +Z is forward and +X is the person's left. Positive yaw turns toward +X. At unit stature the pelvis starts 0.977 m above the floor and the body weighs 55.64 kg. Length scales with stature, segment mass with its cube, motor caps with its fourth power, and inertia with its fifth power. These are model parameters. They have no individual biomechanical calibration.

### Skeleton and controls

The pelvis is free in translation and rotation. The other 38 degrees of freedom per person are powered hinges. The table lists them in local rotation order, grouped by child segment. Attach `_L` and `_R` to each paired limb axis. A + sign is implicit, `s` is +1 left and −1 right. The last column gives symmetric torque caps at unit stature in the same order.

| Parent → child | Hinge names | Local axes | Bounds in radians | Caps in N·m |
| --- | --- | --- | --- | --- |
| Hips → Spine | bend, lean | X, Z | −0.45…1.10, ±0.58 | 145, 120 |
| Spine → Chest | twist | Y | ±0.80 | 86 |
| Chest → Neck | look | Y | ±1.25 | 20 |
| Neck → Head | pitch, tilt | X, Z | −0.58…0.84, ±0.50 | 21, 18 |
| Chest → UpperArm | spread, shoulder, twist | Z, −X, Y | ±1.95, −1.40…2.90, ±1.40 | 58, 78, 34 |
| UpperArm → Forearm | elbow, pronate | −X, Y | 0…2.55, ±1.60 | 55, 14 |
| Forearm → Hand | wrist, wristRoll | X, Z | −1.55…2.05, ±0.94 | 21, 14 |
| Hand → Fingers | curl | −sZ | −0.43…0.48 | 2 |
| Hand → Thumb | thumb | sZ | −0.43…0.48 | 2 |
| Hips → Thigh | hipTurn, hipRoll, hip | Y, Z, X | ±0.86, ±0.80, −2.15…0.76 | 90, 150, 230 |
| Thigh → Shin | knee | X | 0…2.55 | 205 |
| Shin → Foot | ankle, ankleRoll | X, Z | −0.92…0.85, ±0.55 | 135, 90 |
| Foot → Toe | toe | X | −0.75…0.22 | 18 |

At rest, hip and ankle are −α, knee is 2α and α = acos(0.896 / 0.900). Spread is 0.18s, shoulder −0.12, elbow 0.28 and each digit drive −0.12 rad. Other hinges rest at zero. Some recorded studies initialize a pose before tick 0. Motors can be disabled. Passive damping, limits, gravity, inertia and contacts remain. Parent and child shapes skip self-collision, as do the adjacent spine and upper-arm or thigh proxies. Other non-adjacent segments and other bodies can collide.

[Pose fitting](../src/lab/pose.ts) places the existing rig's Hips, Spine, Chest, Neck, Head, UpperArm, Forearm, Hand, Thigh, Shin, Foot and Toe at their corresponding solver frames. Arm and leg bind directions are corrected in parent space. Each Fingers pad drives Index, Middle, Ring and Little together. Thumb has an opposing hinge. The palm fit uses a shared copy of the hand mesh. Clavicles follow the chest. The cuffs, pleats, hem, hair, earrings, eyes and facial expression are visual controls. The original GLB and Blender master are untouched.

[Fit checks](../tests/fit.test.ts) sample the eye, wrist and sole frames at two statures and skin vertices at the desk and during handoff. In the sampled grips the fingers and thumb meet the load within 3 mm, and the palm and cuff stay clear. The push allows a 5 mm thumb tolerance. Art can still intersect under unusual poses, particularly in falls. Garments cannot hold weight or catch on furniture.

### Drives and timing

One outer tick is 1/60 s. Graphics, camera movement and paused menus never integrate physics. Interactive play can slow under load. The [motor requests](../src/physical/skills.ts) use an inclusive start tick and an exclusive end. Ease in is part of the duration. A cancellation removes future drive and preserves the impulse already delivered. Completed effects remain if a later request is unsupported. The developer log records gaps separately from the personal feed.

- **Direct joint drive** uses position in rad, speed in rad/s or effort in N·m. A manual axis takes priority while active. Its optional cap can reduce the motor limit. Position and velocity targets use bounded feedback with MuJoCo bias compensation. Effort applies the requested bounded torque directly. Passive damping and reaction torque can still stop or reverse motion. A requested motor angle is rounded to nanoradians to avoid platform-dependent inverse-trig noise. Integration state stays at solver precision.
- **Reach** maps a wrist location to shoulder, elbow and wrist goals. Coordinates use the pelvis heading and nominal standing height, scaled with stature. **Grip** closes the two opposing pads with a normalized target from 0 to 1. The slider controls a target closure, so 70% does not specify a force in newtons. The simulator measures the resulting force. A grip can slip under load or miss entirely.
- **Step** takes lateral and forward metres and a yaw change. **Look** takes pitch down and yaw left. The UI uses degrees for these angles and the motor API uses radians. A step uses the whole requested interval. Sit and rise use the same hip, knee and ankle motors. They have no seat attachment.
- **Controller switches** suspend resting posture, stepping, recovery, balance or all motors for the selected body. Cancel the suspension to restore the configured mode. An accepted recovery step appears in **Commands** and can be cancelled separately. Passive contacts and joint stops remain when all motors are off.

### Balance through the joints

Start with **Balance · chest push**. In the opening view, read the three bodies from left to right. **Inspect** shows the enabled controller, pelvis height, tilt and external torque. The experimenter's push appears separately in **Commands**. **Setup** restarts the room and can override the balance mode for all participants. **Original** restores the mixed setup. The original 54 studies and old recordings keep their original defaults.

| Mode | What the controller does |
| --- | --- |
| Pelvis aid (`assisted`, also the default when omitted) | At each physics substep, use ideal pelvic tilt, heading error and local angular velocity to apply a turning moment of up to 115 N·m per axis directly to the pelvis. Requires an upright body with a sole, toe or seat touching an upward-facing fixed surface. This can add angular momentum. |
| Off (`off`) | Remove the external moment. Keep normal joint drives, including resting posture and the original step pattern. In both this mode and the original assisted mode the independent recovery switch can still trigger a step if pelvic speed exceeds 0.52 m/s while the pelvis is high. |
| Joints (`joints`) | Use the existing torque-limited hip, knee and ankle motors. Pressure shifts and foot placements are targets. No direct pelvis force, foot lock, change to the floor or attachment to a load is used. Suspending balance restores the Off behaviour for the interval. |

The [controller](../src/physical/balance.ts) runs inside the simulator, below the operator interface. At 60 Hz it plans a sequence of weight transfers from the **current** step request using an inverted pendulum approximation. Distances in joint mode are metres at every stature. Older modes scale nominal stride length with stature. A request can take several footfalls. At rest, recovery estimates where support would need to move using the horizontal position of the pelvis relative to the ankles and its velocity, rotated into the commanded heading. It records a 48-tick step when that estimate leaves its bounds. A sit or an existing or recently completed step suppresses a new recovery.

On each physics substep it uses exact joint positions, speeds, bias torques, pelvis orientation and angular velocity, contact flags for its own feet, the locations and axes of its own joints, ankle velocities and the mass distribution of its upper body. The latter measurements are world-space vectors used to estimate relative motion and moments. The controller estimates equal weight sharing in double support. It accounts for the torso and arms leaning away from the pelvis without reading the mass or position of a carried object. It damps tilt and corrects the swinging ankle relative to its supporting partner. A direct joint command takes priority on that axis, including its lower torque cap.

These are **ideal solver measurements**. The motor loop does not have to infer posture from the delayed personal sensors. It has no learned policy, route planner, preview of later requests or access to a scene-specific tactic. State consists of the existing heading, timed commands including recovery, and solver state. A restore recomputes contact and motor feedback without a separate controller history. See [behaviour tests](../tests/balance.test.ts), the [substep audit](../tests/balance-audit.test.ts) and [recording tests](../tests/playback.test.ts).

#### What happened in the comparison

The [measurement script](../scripts/body-balance.mjs) restored all 38 runs to identical final states. The first four studies put multiple bodies in one room. Any contact between participants fails those comparisons. Other studies restart separately for each controller. The two walkers in the original **Walk and turn** can interact. With balance off they fall and make contact, so their later motion is coupled.

| Experiment | What happened with joint feedback |
| --- | --- |
| Push forward at the chest for 0.1 s | At 175 N the body stayed on both feet, tilted 4.8° and settled in 1.72 s. The body with balance off fell. At 300 N both fell while the original pelvis aid kept its wearer upright. After the joint-controlled fall the two final pelvis positions differed horizontally by about 16 cm. |
| Same 220 N push, recovery enabled or suspended | Only the body allowed to step stayed up. The reaction began at tick 50. It ended 260 mm forward at 720 Hz and 279 mm forward at 1,440 Hz. Settlement took 1.68 and 2.47 s respectively. |
| Move 200 mm forward, then stop | At both rates the pelvis advanced 191 mm. Both feet cleared the floor by about 39 mm, with three landings in all. The body settled in 0.42 s after the request ended. |
| Walk, turn and move sideways | At 720 Hz the two bodies advanced 827 and 822 mm by the end of the 830 mm request. Both stood through the turn and sideways motion. Neither had a full quiet half second at the end. The shorter body's final turn differed by about 4° between rates. |
| Reach and turn on a less grippy floor | With 91% stature, an initial heading of −1.11 rad, an extended right arm and floor friction 0.44, a request for 330 mm forward, 70 mm right and 12° of turn produced 315 mm forward, 71 mm right and about 13° at both rates. |
| Carry a tray 260 mm left and back | The return trip lasts 13 s with the original grip requests held. At both rates the separate cylinder finished supported by the tray 1.189 m above the floor. The pelvis finished 11 mm left and 38–39 mm back. The first controller dropped the cylinder after the return. Accounting for the upper body's weight distribution and taking shorter lateral steps kept it up. |

**Changing the load.** A separate [transfer check](../tests/balance-audit.test.ts) kept the controller and commands fixed. It swapped the 150 g cylinder for a 230 g rectangular block, turned it 0.42 rad, moved it 35 mm left and 15 mm forward, and reduced floor friction to 0.57. At both rates the block stayed at least 80 mm above its starting height throughout the two steps and final pause. At the end both hands supported the tray and the tray supported the block.

Measurements sample the end of each 60 Hz tick. Left and forward travel are projected onto the starting heading. A footfall requires both sole and toe to clear the floor by over 10 mm while the other foot supports more than 10 N, then a return above 10 N. Slip integrates the normal-force-weighted horizontal speed of contact points. A fall is a pelvis height below 0.4 m times stature. Settlement requires both feet supporting at least 10 N each, tilt within 5°, pelvis speed at most 0.04 m/s and angular speed at most 0.15 rad/s continuously through the last half second. Time is measured from the end of the last requested step or push, or from the start if neither was requested. A quiet pelvis alone does not prove that a grasp succeeded. Check **Load height** and the final contact surfaces.

### Rooms, contact and measured forces

[Fixtures](../src/physical/schema.ts) separate the bodies from their render meshes. The palace uses the existing floor, sliced moon gate, walls and measured furniture. Architectural collision volumes simplify decorative edges and roofs. Room boxes use bottom Y. Object parts use centres and full extents. Boxes, spheres and cylinders use native primitives. Parts in `pieces` use offsets in the parent frame. Each contributes mass, centre of mass and inertia. Initial orientations and the JS accessor use XYZW quaternions. Free-body linear velocity is world-space and spin is body-local. The raw MuJoCo state uses its native WXYZ convention.

A passive sliding leaf has a travel interval in metres with damping and dry friction. Each hinged lid pivots about the rear edge with stops in radians, damping and friction. Contact moves them. A separate obstruction can limit travel. A ray through the opening uses the same moving geometry for acoustic loss. Moving a camera cannot open anything.

The [model builder](../src/physical/room.ts) requests gravity −9.81 m/s² along Y, implicitfast integration, elliptic cones and geometric mixing of the two sliding coefficients. A 0.36 surface against a 1.0 surface has μ = 0.60. The sole has coefficient 1, opposing pads 1.3. Loose hard pairs have separate normal and tangential contact time constants (2.5 ms and 45 ms) to avoid a false vertical launch during sliding. Human contacts use a softer response. The normal contact, tangential resistance, torsional friction and rolling resistance depend on the pair. See [MuJoCo contact modelling](https://mujoco.readthedocs.io/en/stable/modeling.html#contact-parameters) and the [pair reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html#contact-pair).

The default uses MuJoCo’s [primal NoSlip iteration](https://mujoco.readthedocs.io/en/stable/computation/index.html#noslip-solver) with an impedance ratio of 10. Turning it off restores the earlier regularized solve with ratio 5. This [reduces slow drift](https://mujoco.readthedocs.io/en/stable/modeling.html#preventing-slip) under a steady load. The objects can still slip. Both settings use identical surface coefficients.

- The base rate defaults to 720 Hz, 12 steps per outer tick. Available bases are 240, 480, 720, 960, 1,440 and 1,920 Hz. [Refinement](../src/physical/resolution.ts) doubles the whole scene's rate above 1.2, 2.4, 4.8, 9.6 and 19.2 m/s, up to 32×. It estimates surface travel from translation, rotation and the change in speed expected from a push on a free object, rail or hinge. For people it monitors the floating pelvis. This is a bounded estimate. It cannot anticipate every fast limb or secondary collision.
- A slow soft constraint can compress through a very thin obstacle. For fast hard pairs the normal reference time is capped at half the estimated time to cross the sum of their minimum half-widths. MuJoCo's two-step safety floor stays enabled. The changed pair times are recorded. Disabling refinement also disables this adjustment. Native [speculative contacts](https://mujoco.readthedocs.io/en/stable/computation/speculative.html) stay on. Their synthetic distances do not represent penetration. For fast pairs a native distance query checks whether the surfaces are actually separated.
- [Contact measurements](../src/physical/forces.ts) read the solved wrench in every substep. `contacts` is the last solved substep. Its vector is the force on surface B in world coordinates. `impacts` integrates every pair throughout the tick, including contacts that have already ended. Linear impulse is in N·s and angular impulse about the world origin is in N·m·s. Peak normal force sums simultaneous points on the pair. Contact pressure and peak force can depend on time resolution. The [tests](../tests/dynamics.test.ts) compare to [mj_contactForce](https://mujoco.readthedocs.io/en/stable/APIreference/APIfunctions.html#mj-contactforce) for 3, 4 and 6 contact dimensions, and to the resulting change of momentum.
- [Reactions](../src/physical/contact.ts) group contact forces on an object by opposing surface. An upward contribution over 0.01 N counts as support. It need not carry the full weight. A hand squeezing down on the desk can increase the table's reaction. A second grip can share a load without forcing a transfer.

### Personal evidence and replay

| Input | Sampling | Delivery |
| --- | --- | --- |
| Eye | 448 × 280 PNG, 57° vertical field, 6 Hz staggered by actor | 2 ticks later |
| Body | 60 Hz, angles, speeds, efforts, local touch and impact, head gyro, specific force and up | 1 tick later |
| Ear | 60 Hz, local steps, knocks and paced speech with bearing, strength and masking | 1 tick later, 1 second of history |

Each [private eye](../src/lab/scene.ts) renders offscreen from its own head site in a stage with intact occluders. **Reach to pixel** resolves a normalized top-left image coordinate using that exposure's depth. A three-second limit applies. The chosen surface becomes a single body-relative wrist request plus the operator's offset. It never refreshes from a later object position. The [operator interface](../src/physical/operator.ts) exposes personal input, requests and cancellation tickets. Precision state, hidden objects, command lists and developer errors stay outside it.

Touch pressure is an estimate from normal force over 1 cm² at the fingers or 10 cm² elsewhere, scaled by stature squared. Sound uses distance attenuation and the nearest blocking surface with an assigned loss. It approximates audibility, with no reflected sound or room acoustics solver.

[Save and replay](../src/lab/playback.ts) keep the engine version, initial state, settings, sensory clock and history, motor requests, external loads, edited inputs and current checkpoint. Recordings are privileged. Opening one starts from a known built-in fixture and replays its edits to verify the integration state. Seeking reconstructs delayed exposures and preserves the original pixel choice. Editing an earlier tick branches the recording by dropping later manual edits. The older recordings retain their stepping rule and friction settings. Exact comparisons apply to the tested engine and build. No model runs during replay.

## What the measurements show

The [whole-body review](../test-results/body/Review.html) at `d1a955d` covered 43 of the original 54 setups. It predates the joint balance study. All 86 runs at 720 and 1,440 Hz restored twice to the same final dynamics and sensory histories (172 checks). The remaining 11 setups, including the earlier friction control, and the secondary 480/960 Hz sweep are outside this snapshot. The run was stopped to limit machine load. Previous recordings with different friction settings are excluded. The lab and film can be used independently of this batch.

The [comparison script](../scripts/body-evidence.mjs) checks each load’s final position within 40 mm and peak rise within 30 mm. For every person it checks final pelvis position within 100 mm, whether the pelvis dropped below 400 mm and how many recovery steps were requested. For every mechanism it checks final slide travel within 5 mm or peak lid angle within 0.025 rad. At tick 276, where available, the hands and pads supporting each object must agree. A full run includes an additional 1,920 Hz trace for cases flagged in either rate pair.

**In that first batch, 42 of 43 measured setups met these limits.** These checks concern repeatability of outcomes. A failed lift can be repeatable. The limits do not test every intermediate contact, rotation or force. They also do not establish anatomical accuracy.

### Completed control sweep

The integrated physical branch kept the same thresholds. The full set has 54 setups at each of four base rates, plus a 1,920 Hz run for each of two exceptions. [Select a trace](../test-results/body/Review.html) to inspect the old grouped-hand model at a particular tick.

| Comparison | All outcome tolerances met | Final centre difference for load 2 on Unstable tray | Earlier friction control |
| --- | --- | --- | --- |
| 720 and 1,440 Hz | 52 / 54 | 48.3 mm | 305.1 mm |
| 480 and 960 Hz | 53 / 54 | 9.1 mm | 117.7 mm |
| 1,440 and 1,920 Hz, exceptions only | Extra sensitivity check | 19.7 mm | 14.0 mm |

The earlier-friction control also disagreed on which hand surfaces still supported the tray at tick 276 in both original pairs. Rate sensitivity matters especially near a loss of contact. The 1,920 Hz checks do not replace the original failures.

### Experiments to inspect

All numbers below are from the default 720 Hz base unless another rate is specified. Object travel uses the simulated body origin. The reported foot slip integrates the force-weighted tangential velocity at sole contacts with the floor above 10 N.

| Study | Observation |
| --- | --- |
| Cylinder and Flat block | Each rose 186 mm at the usual 70% closure. The weak grip lifted the cylinder 2 mm. The 11 kg cylinder rose 1 mm. |
| Rough and Polished | With the same 56% closure, a rough 1.25 kg cylinder rose 179 mm. The polished cylinder slipped and rose less than 1 mm. Changing the shape to a box gave the same split. |
| One desk, two statures | The person at 93% stature raised the object 9 mm using the same wrist inputs. Changing only the reach targets in **Revised reach** gave 160 mm. |
| Pass a loaded tray | At tick 201 both people gripped the rails. The first exerted 13.57 N upward and the second pressed down with 6.41 N. The first grip expired at tick 232. By tick 241 the receiver supplied 7.40 N upward alone. In **Early release**, the tray was on the desk at tick 201. |
| Resisted push and Slick floor | The same reach moved a 6 kg block 150 mm forward on normal footing and 45 mm on the slick floor. Left and right slip went from less than 1 mm each to 100 and 94 mm. |
| Loose pusher and Jammed leaf | With a loose block between hand and screen, the screen moved 280 mm. Another block limited it to 150 mm. |
| Hinged lid and Blocked lid | The lid reached 0.922 rad. An overhead obstruction limited the same attempt to 0.253 rad. Gravity closed it again. |
| Recovery step and No recovery | After 560 N for 0.1 s the recovery step started at tick 46 and the minimum pelvis height was 966 mm. With stepping disabled it fell to 98 mm. A 710 N push produced a fall even with a recovery step. |
| Walk and turn, Sit and rise | Walking ended with the pelvis at 977 mm. Disabling upright assistance led to a fall. In the seated trial the pelvis descended to 530 mm and returned to 977 mm. |
| Moon gate and West threshold | The same backward steps ran from ticks 115 to 280 and 335 to 505. The held cylinder travelled 1.69 m through either doorway. With a physical barrier it moved 0.76 m and remained on the approach side. |

**Unstable tray** was the exception. A 4 kg cylinder tipped onto its side as the tray landed. Both rates left it resting on the tray. Its final centre positions differed by 48.34 mm, mostly along Z. Choose **Show differences** to see the divergence near the end. The [separate earlier friction control](../tests/friction.test.ts) spilled the cylinder at both rates. Only the 720 Hz run then struck a toe at tick 313. The solver settings can change the outcome of a marginal grip.

### Checks outside the demonstrations

- In the [30-second holds](../tests/friction.test.ts), a 5.5 N horizontal pull on a 1 kg box was below the 5.886 N friction limit. Its maximum horizontal excursion fell from 13.411 mm to 0.155 mm with the new settings. Peak vertical drift in a sustained grasp was 0.072 mm for the light cylinder and 0.412 mm for the 1.25 kg cylinder. Both dropped on release.
- The [physical checks](../tests/dynamics.test.ts) include free flight, momentum, a rolling comparison on a slope, breakaway, stopping distance and fast impacts. A 12 mm sphere, cylinder and box weighing 10 g each met a 5 mm panel in 972 trials across six starting gaps, six base rates and nine force levels. Every impact was detected, overlap was under 4 mm and the impulse agreed with the change in momentum. This finite sweep gives no guarantee for arbitrary speeds or thicknesses.
- In [offline Chromium](../tests/body.mjs), sixteen selected states, including recovery and the full 13-second carry, exactly matched headless physics with offscreen eyes and again with the spectator drawing. In the aperture trials the words remained “Wait.” At tick 202 a jade-to-red change affected only image bytes when visible. With the cue hidden the complete packets matched, including the image. The voice at tick 176 was loud and intelligible with the wider opening and faint without words when obstructed. Changing the spectator angle and seeking back preserved the image.
- The [chart checks](../tests/body-report.mjs) compare every exported value of the selected series to the source trace and open the selected tick in the lab. They also verify that hiding the page pauses the clock, returning leaves the clock stopped, and a paused view requests no additional frames.
- The [balance report checks](../tests/body-balance.mjs) compare plotted readings with the measurements at both rates, open a selected body and confirm the final load support. For **Walk and turn** and **Pass a loaded tray**, the original model, full trace and both saved checkpoints reproduced byte for byte at 720 and 1,440 Hz.

## Performance and remaining limits

The table below records the original joint balance review. A later check found that following a person could schedule an extra spectator draw. The [integrated review](physical.md#performance) counts the actual draws and reports fresh measurements for every mode.

The [benchmark](../tests/body-performance.mjs) ran in headless Chromium 148 with WebGL 2 through ANGLE Metal on an Apple M4. Both modes used the same [loaded trays](../src/content/workload.ts), current friction settings and 720 Hz solver base. After warmup the lab drew 150 frames at 1920 × 1080 over five simulated seconds with two ticks per frame. Each person took steps while gripping a tray with a separate cylinder. Each eye camera produced 30 images at 448 × 280. No model calls were made.

| Mode, bodies and view | Frames/s | Median / 95th / worst frame, ms | Simulated s per wall s | Physics ms per simulated s | Eyes ms per simulated s | Submit ms per frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pelvis aid, 1 wide | 120.0 | 8.3 / 9.2 / 10.2 | 4.00 | 114.4 | 41.6 | 1.48 |
| Pelvis aid, 5 wide | 37.3 | 25.0 / 33.4 / 41.7 | 1.24 | 514.9 | 218.4 | 1.95 |
| Pelvis aid, 10 wide | 17.9 | 58.3 / 66.6 / 67.0 | 0.60 | 1106.5 | 468.3 | 2.62 |
| Pelvis aid, 5 following | 32.1 | 33.3 / 41.7 / 41.8 | 1.07 | 519.2 | 296.6 | 1.87 |
| Joints, 1 wide | 120.0 | 8.3 / 9.0 / 10.2 | 4.00 | 124.3 | 42.2 | 1.54 |
| Joints, 5 wide | 35.2 | 25.0 / 41.6 / 41.8 | 1.17 | 559.3 | 218.5 | 1.99 |
| Joints, 10 wide | 17.0 | 58.3 / 66.7 / 66.8 | 0.57 | 1192.3 | 466.3 | 2.60 |
| Joints, 5 following | 30.5 | 33.3 / 41.7 / 50.0 | 1.02 | 562.7 | 298.9 | 1.97 |

With two ticks per draw, 30 fps corresponds to real time. Interactive playback follows its selected speed. Submission time measures the spectator draw call on the CPU. Eye time includes offscreen rendering and readback. The columns omit some costs, including frame scheduling. The [older gallery baseline](contact.md) used driven bodies and a different workload.

**Five figures met the target on average in this run.** Following one of five with joint feedback left little room for extra work. The slowest frame took 50 ms against a 33.3 ms budget. Ten bodies fell below real time in both modes. With ten and joint feedback, physics alone took 1.19 s per simulated second. These short measurements cover one scene on one machine.

The lab remains separate from the gallery. This original benchmark used simplified rigid segments, grouped fingers, ideal joint measurements and programmed stepping. The original studies retain the optional pelvis aid. See [the new measurements](physical.md#performance) for the detailed body, separate private eye cost and corrected frame counts.

## Run a physical fixture without graphics

From the repository root with Node 24, this checks a one-kilogram sphere under gravity. After one simulated second the centre is approximately 0.05 m above the floor. Replace the sphere with another part or add bodies in the fixture. Call `free()` when finished with a world so that MuJoCo can release its native allocations.

```sh
node --input-type=module - <<'NODE'
import { PhysicalWorld } from './src/physical/world.ts'
const w = new PhysicalWorld({
  name: 'Drop',
  people: [],
  objects: [{ at: [0, 1.05, 0], size: [0.1, 0.1, 0.1], kg: 1, shape: 'sphere' }],
})
try {
  w.advance(60)
  console.log(w.tick, w.at('loose0'))
} finally {
  w.free()
}
NODE
```
