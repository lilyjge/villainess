# Whole-body physics in the palace

[Open the lab](../test-results/body/Body.html) · [Watch the film](../test-results/body/motion.mp4) · [Explore the measurements](../test-results/body/Review.html)

The first scene is a handoff. The tray and the cylinder on top are two free bodies. Pause at tick 201 and select **Colliders**. Four hands have made contact with the side rails. Step ahead to see the first person open her hands. Try **Early release** with the same geometry. There is no handoff event that changes an owner. The evidence for support comes from forces on the objects.

The lab starts paused. It stops requesting frames when idle. Hiding the tab pauses interactive playback until you choose **Play** again. The [original gallery](../README.md#physical-free-play) and [one-hinge comparison](contact.md) remain available. No story, hosted decisions, training, or login are needed.

## Reproduce the review

For a fresh checkout, use Node 24 with `npm ci`. Opening any of the three existing files above requires no build. For the visual checks install Playwright Chromium with `npx playwright install chromium`. Run from the repository root.

```sh
npm run body
```

The following are independent checks and optional exports. They can be expensive. Run them individually. The default test command limits concurrent test files to two.

```sh
npm test
npm run test:body
npm run body:measure
node tests/body-report.mjs
npm run body:film
npm run benchmark:body
```

- `npm run body` builds a self-contained WebGL 2 page with the solver, day rig, textures and licenses embedded. Open the local file directly. Everything generated here goes under the ignored `test-results/body/` directory.
- `npm run body:measure` takes several minutes without graphics. Each rate gets the generated MuJoCo model, a trace and two JSON replay points under [measurements](../test-results/body/measurements/). The model describes the initial mechanism. Use the recorded initial state and timed inputs with the [stepper](../src/physical/world.ts) to reproduce the motion. The XML alone has no operator.
- After an interruption, `npm run body:measure -- --available` recovers only complete rate pairs from disk without stepping the simulation. It checks the initial state, model XML, clock, bookmark settings and solver file timestamps. `npm run body:measure -- --resume` also simulates the missing runs. The plain command makes fresh recordings.
- `npm run body:report` rebuilds the charts from those traces. Use **Show differences** to cycle through the failed comparisons. Click or drag on the chart, then choose **Inspect** for either rate to open that tick in the lab. CSV exports the selected quantity for both runs. The page embeds its data. Keep the files together for links to the film, lab, models and recordings.
- Exporting the film needs FFmpeg with libx264. It is silent, runs for 81.27 seconds and includes real-time and slowed views. Paired shots use the same scene time. The numbers come from the simulated bodies. The second shot shows simultaneous contact. The receiver initially presses down, as the signed measurements below show.
- Run the benchmark by itself. It uses the Mac's GPU via Chromium and records every frame interval in [performance.json](../test-results/body/performance.json). The [gallery checks](../README.md#local-development-and-verification) and `npm run physics` followed by `node tests/bench.mjs` exercise the earlier paths separately.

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
- **Controller switches** can suspend resting posture, stepping, recovery, upright torque or all motors. Foot placement, weight shift and reach use simple programmed targets. A short recovery step can be triggered by pelvic speed above 0.52 m/s while the pelvis is high. It is logged like any other step. A bounded external couple of up to 115 N·m per axis assists pelvic orientation while upright with a sole, toe or seat in contact with an upward-facing fixed surface. It can add angular momentum. There is no external translation, path planner, automatic grip or target following. Passive components continue to work with all motors off.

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

The current [review](../test-results/body/Review.html) covers 43 of 54 setups. All 86 runs at 720 and 1,440 Hz restored twice to the same final dynamics and sensory histories (172 checks). The remaining 11 setups, including the earlier friction control, and the secondary 480/960 Hz sweep are outside this snapshot. The run was stopped to limit machine load. Previous recordings with different friction settings are excluded. The lab and film can be used independently of this batch.

The [comparison script](../scripts/body-evidence.mjs) checks each load’s final position within 40 mm and peak rise within 30 mm. For every person it checks final pelvis position within 100 mm, whether the pelvis dropped below 400 mm and how many recovery steps were requested. For every mechanism it checks final slide travel within 5 mm or peak lid angle within 0.025 rad. At tick 276, where available, the hands and pads supporting each object must agree. A full run includes an additional 1,920 Hz trace for cases flagged in either rate pair.

**42 of 43 measured setups met these limits.** These checks concern repeatability of outcomes. A failed lift can be repeatable. The limits do not test every intermediate contact, rotation or force. They also do not establish anatomical accuracy.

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
- In [offline Chromium](../tests/body.mjs), twelve selected states exactly matched headless physics with offscreen eyes and again with the spectator drawing. In the aperture trials the words remained “Wait.” At tick 202 a jade-to-red change affected only image bytes when visible. With the cue hidden the complete packets matched, including the image. The voice at tick 176 was loud and intelligible with the wider opening and faint without words when obstructed. Changing the spectator angle and seeking back preserved the image.
- The [chart checks](../tests/body-report.mjs) compare every exported value of the selected series to the source trace and open the selected tick in the lab. They also verify that hiding the page pauses the clock, returning leaves the clock stopped, and a paused view requests no additional frames.

## Performance and remaining limits

The [benchmark](../tests/body-performance.mjs) ran on an Apple M4 with Chromium 148 and WebGL 2 through ANGLE Metal. **This baseline predates the last contact refinements and the NoSlip change.** It has not been repeated with the final settings. Each [workload](../src/content/workload.ts) warmed up, then drew 150 frames at 1920 × 1080 over five simulated seconds with two ticks per frame. Each person gripped a tray carrying a separate cylinder and took steps. Each eye camera produced 30 images. The solver base was 720 Hz.

| Bodies and view | Frames/s | Median / 95th / worst frame, ms | Simulated s per wall s | Physics ms per simulated s | Eyes ms per simulated s | Submit ms per frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 wide | 120.0 | 8.3 / 9.4 / 10.2 | 4.00 | 103.8 | 37.8 | 1.34 |
| 5 wide | 38.6 | 25.0 / 34.7 / 42.0 | 1.29 | 486.4 | 223.8 | 1.79 |
| 10 wide | 18.3 | 57.9 / 58.8 / 66.7 | 0.61 | 1055.4 | 490.1 | 2.38 |
| 5 following | 33.7 | 32.9 / 41.5 / 42.2 | 1.12 | 496.8 | 281.1 | 1.76 |

Frame throughput can exceed the real-time target because this test always runs two ticks per draw. Interactive playback follows its selected speed. Submission time measures the spectator draw call on the CPU. Eye time includes the offscreen render and readback. The three columns omit some costs, including frame scheduling. The [older gallery baseline](contact.md) used driven bodies and a different workload. It serves as a reference for what the gallery can display.

Five figures exceeded 30 frames/s on average in that run. Their slowest frames missed the 33.3 ms budget. Ten fell below real time even before the last changes. Recheck the final settings on the intended hardware before relying on a figure count. The review lab stays separate from the gallery. The body uses simplified rigid segments, grouped fingers, a bounded upright aid and approximate touch and hearing. Its recorded motions have no smart controller to adjust a failed grip or plan around a barrier.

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
