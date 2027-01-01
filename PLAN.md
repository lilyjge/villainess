# A living palace

Build a persistent 3D world where people can notice each other, pursue their own business and improvise together. A visitor can watch anyone from anywhere without affecting them. The first proof is an ordinary day at court. *The Crimson Sachet* is one optional story to run in that world.

**Long-term goal.** Give a character the freedom to attempt anything a person in her circumstances could try in real life. Success depends on her body, skills, tools, time, physical surroundings and other people’s choices. The pilot starts with a few versatile capabilities and tests how far they carry across situations.

## Current direction · physical simulation first

**The numbered roadmap is on hold.** Preserve the working milestone 6 baseline on `main`. Leave the studies on `codex/milestone-7` and `codex/milestone-8` for later review. Defer decisions about consciousness, the cast and the story. The immediate goal is a physical world and a human body that a person, a program or a future agent can operate through the same controls.

### Simulation salvage · merged

`codex/simulation-salvage` started from `main` at `c4b22b9`. It extracts the following from `codex/milestone-9` at `83a6c2f` without importing either study. Keep the original branches for comparison. The approved tree was squash-merged into `main` as `8439324`. Use that commit as the reference for comparisons.

- [The physical room](src/content/palace.ts) combines the measured west rooms, sliding screens and north hall with a single directly controlled resident. The [alternate master and export](character/README.md#day-at-court) coexist with the original gallery assets.
- [Loose bodies](src/world/rigid.ts) use Rapier. The [hand and foot tests](tests/stroke.test.ts) exercise the same impulse calculation with different loads. [Carrying tests](tests/stability.test.ts) cover slip and tipping. [The room check](tests/palace.test.ts) restores a falling weight in midair, verifies its landing and exercises routes through both wings.
- The gallery keeps its inspector, separate eye camera and saved evidence. The additional [motor requests](src/perception/actions.ts) accept body-relative steps or an eligible pixel. Resolved coordinates stay inside the simulator. The [apple room](room/README.md) remains a separate direct-control experiment.
- The day launcher, cast, local routines, social controllers, cognition changes and shared model sessions remain on the old branches. Optional movement aids and reflexes such as collision avoidance and orienting to sound remain programmed. The free-play room has no autonomous goals.

**Gallery limit.** [Driven collision surfaces](src/world/kinematics.ts) can impart momentum to a loose object without the impact displacing the hand. The rig and foot placement approximate motion. Keep these scenes and measurements available as the control for the separate whole-body study below.

**Check.** Run `npm test`, `npm run bundle`, `npm run test:browser -- --offline --simulation` and `node tests/room.mjs`. See [the gallery checks](README.md#local-development-and-verification) for the other variants. All nine saved milestone 6 errands matched on offline replay from a copy of the original ledger and archives. For a local copy with those files, run `npm run court -- --replay --out DIRECTORY`. No milestone 9 day recording compatibility is claimed.

**Performance baseline.** On this Apple M4, `npm run benchmark -- --simulation` measured 87.3, 57.6 and 35.7 mean drawn frames per second with one, five and ten figures at 1080p. Following one of five gave 55.5 fps. These five-second samples used the same alternate rig, staggered private cameras and recorded movement commands with the offline host tests running concurrently. The load settles early. This does not measure sustained contact or a fully dynamic human body.

## Physical simulation plan

### Current review · the human body

The earlier physical review was squash-merged onto `main` at `b14b881`. The body work is on `codex/simulation-anatomy` for review. [Open the lab](test-results/body/Body.html), [watch eleven movements](test-results/anatomy/Movement.mp4) or [try the joint interface](docs/anatomy.md#drive-a-joint).

Give an operator a plausible adult body at rest, expose the individual joints and senses, and let contact and gravity decide the outcome. Design how to use it in a later discussion. Leave walking, balancing, reaching for an object, picking up the apple, motor learning and consciousness out of this review.

1. Check the whole chain from shoulder blade to fingertips. Compare the wrist in extension, flexion and side bend, then the two sides together. Examine the arched palm, thumb opposition to each fingertip, a relaxed hand and a closed fist. Inspect both the visible surface and the solved contact.
2. Check the same assumptions at the spine, neck, hips, knees, ankles and feet. Measure mass distribution, available axes, combined limits, contact at rest, the effects of a load, loss of support and release. Keep the base free. Make posture assistance explicit and switchable.
3. Give a person access to the same low-level joint interface in a lab and in code. Check replay, visible anatomy from several angles, the private view and performance. Keep the original recordings reproducible with their original body.
4. Review proportions, movement, fit to contacts and known approximations before choosing any policy for using this body. A successful manipulation is unnecessary here.

**Current checks.** The [adult model](src/physical/human/body.ts) has 126 motor axes, including three physical segments for each long finger, a separate thumb ray, mobile outer palm and individual toes. Run `node --test tests/anatomy.test.ts`. Posture uses bounded joint servos. The [practice figure](character/README.md#practice-figure-for-the-physical-lab) now follows the solved links. Check its [hand poses](character/views/Practice-hands.jpg) and run `node --test tests/practice.test.ts` to measure skin alignment at actual contact. The exported skin also has to meet the physical contact point on either hand while pressing a small sphere or cube.

**Hands-on review.** Build with `npm run body`, open [Body.html](test-results/body/Body.html) and try **Human anatomy**. Compare **Curl together** with **Curl, then fold thumb** after a reset. Both request the same angles. Different contacts stop the index finger. Switch from **Figure** to **Contacts** and **Colliders**. Change the side, select another region, or turn off the motors. Choose **Setup → Adult anatomy** to reuse the geometry of another study without its scripts. Check with `npm run test:anatomy` and `node --test tests/anatomy-lab.test.ts`. The browser check compares saved states and personal evidence after a camera change, seek and replay. Changing a visible tile with speech held fixed changes only the image. With a screen in the way, all inputs match.

**Passive motion.** Compare **Extend · fingers free** with **Flex · fingers free** on the same side. Zero finger effort leaves elastic tension, gravity and contact active. **Release** does this for one region. **Neutral** re-engages its starting targets. Run `node --test tests/coupling.test.ts` for both hands, load transfer at the hip, knee and ankle, torso contact at deep flexion and a return from torque or velocity to position. The same test checks that cycling the bend under sideways load cannot gain energy from the passive stops.

**Loads and inertia.** Each [operator](src/physical/operator.ts) can inspect its own local chain and request angle, speed or torque. The arm and leg segments use separate mass centers and inertias. The headless checks compare gravitational moments at three sizes. The same index finger command stops at different angles against a small cube and a sphere. After cancellation the finger separates from both surfaces. See [measurements, sources and limits](docs/anatomy.md#how-close-is-it-to-a-person).

**Review before designing control.** Inspect the [hand sheet](character/views/Practice-hands.jpg), [whole figure](character/views/Practice-turn.jpg) and motion under load. `npm run body:motion` recreates the silent film. `npm run benchmark:anatomy` measured 120.2, 38.6 and 18.9 fps for one, five and ten adults at 1080p with private images on this M4. This covers one simulated second per group. Ten missed real time. Sustained performance, distinct characters and contact under extreme combined poses remain open. The body approximates the spine, shoulder blade and soft tissues. The midfoot is rigid. Individual muscles and fatigue remain open.

### Earlier controller studies · merged

**Replay the previous work.** Open the [physical review](test-results/body/Physical.html). Choose **The apple room** and compare the same decisions at each rate. Select **Replay from this view** and take over in **Commands**. To operate without a script, open [Body.html](test-results/body/Body.html) and select **Free play · full controls**. [Operating instructions, measurements and reproduction](docs/physical.md) cover both modes. Run `npm run body` to build the lab without the measurement archive.

The numbered pilot stays paused. The first comparison merged at `7d7506c`. The approved [whole-body lab](docs/body.md) from `codex/simulation-body` at `301aa30` merged at `d1a955d`. The [joint balance](src/physical/balance.ts) work from `codex/simulation-balance` at `ed1bbfc` merged at `040c105`. The integrated physical studies from `codex/simulation-physical` merged at `b14b881`. Preserve these controls and their recordings. The original gallery remains available. The choice of a mind stays open.

**Later control question.** A person tries to slide something across a desk. With a light load she can move it with two fingers. With more resistance she may need to change her grip, lean in or brace against the desk. If the load slips, her hand can overshoot and she may need to take a step. Another person can oppose the motion or let go. A human operator should be able to attempt all of this without a story, hosted model or special command for the object.

### First review · can the world push back?

**Merged from `codex/simulation`.** The [bench and results](docs/contact.md) compare the existing driven surface, a dynamic Rapier hinge and a MuJoCo hinge at 720 and 1440 Hz. With the same torque cap, both dynamic hinges pushed a light block about 125 mm, stalled against an 8 kg load and recoiled on a sliding support. A failed elastic drop in Rapier and a failed stop in the driven control are retained. The offline viewer runs both solvers and accepts different loads. The articulated lab uses MuJoCo WebAssembly. The original gallery keeps Rapier.

**Repeat.** Run `npm test`, `npm run physics` and `node tests/bench.mjs`. Open [the comparison](test-results/bench/review.html) or run `node scripts/bench-film.mjs` to record [the film](test-results/bench/comparison.mp4). The [original palace check](tests/palace.test.ts) stays in the suite. This first experiment isolates a single hinge with a frictionless contact pad.

### Whole-body review · two hands and a loose load · merged

- **Working.** [MuJoCo](src/physical/world.ts) resolves motion and contact for the room, sliding leaves, hinged lids, compound objects and independent bodies. Each has a floating pelvis, 38 torque-limited axes and delayed [personal evidence](src/physical/senses.ts). Hands support loads through friction. The [lab](test-results/body/Body.html) can interrupt a drive, apply a force at a picked point, switch assistance off and restore mid-contact.
- **Try it.** Watch **Pass a loaded tray**, **Early release** and **Unstable tray**. Choose **Free play** and use the **?** guide to lift two objects with manual inputs. Compare **Moon gate**, **West threshold** and **Blocked passage** with the same motor requests. Use [the measurements](test-results/body/Review.html) to open a run at the selected tick or export the plotted series.
- **Checks at `d1a955d`.** All 285 headless tests passed. Twelve recorded states matched in Node, Chromium with offscreen eyes and Chromium with the spectator. The [original comparison](docs/body.md#what-the-measurements-show) includes 43 of 54 setups at 720 and 1,440 Hz. All 172 restores matched. In 42 setups the two rates met every outcome tolerance. In **Unstable tray** the cylinder tipped onto its side on the tray at both rates, but its final position differed by 48 mm against a 40 mm limit. The earlier friction settings produced a spill, retained as a control.
- **Repeat.** Run `npm run body` to build the lab. For existing data, `npm run body:measure -- --available` rebuilds comparisons from complete pairs matching the current solver files. The [operating guide](docs/body.md) lists the separate tests, measurement, film and benchmark commands. The lab pauses in a hidden tab.
- **Original limits.** The original walking mode uses a bounded external upright torque. Four fingers move together against a separate thumb. Clothing is visual. The first sweep stopped after 43 pairs. The integrated review below retains that control and covers all 54 setups.

### Balance through the joints · merged

**Question.** The original controller applies up to 115 N·m per axis directly to the floating pelvis when supported. Can the same person stand, withstand a disturbance and move using only limited joint motors and ordinary contacts?

**Merged at `040c105`.** Open the [comparison](test-results/body/Balance.html) and choose **Watch in lab**. In **Balance · chest push**, the body on the left has the original pelvis aid, the middle body has balance off and the right body uses [joint feedback](src/physical/balance.ts). The same controls work in the other rooms. Manual commands take priority. The [controller guide](docs/body.md#balance-through-the-joints) describes the ideal internal measurements and programmed gait.

- **Balance and recovery.** With joint feedback, a 175 N push for 0.1 s settled without a step. At 220 N, the person stayed upright only when allowed to step. At 300 N she fell. The original pelvis aid held her up even then. The two final landing positions with joint feedback differed by 16 cm between solver rates.
- **Travel and load.** A 20 cm request moved the pelvis 19.1 cm. After two 26 cm sidesteps and a pause, a loose cylinder was still on the tray at 13 s. The person ended 11 mm left and 38–39 mm behind the start. The same requests also carried a heavier off-centre block on a less grippy floor. Turning and stopping still need work.
- **Checks.** All 298 headless tests passed. The [force audit](tests/balance-audit.test.ts) checks each substep for edits to the floating body, extra forces and altered contact settings. All 38 runs across nine studies restored exactly at their own solver rate. Sixteen states matched in Node and Chromium with offscreen eyes, with and without spectator rendering.
- **Performance.** The [1080p benchmark](docs/body.md#performance-and-remaining-limits) on an Apple M4 measured 35.2 fps wide and 30.5 fps following one of five joint-controlled people. Ten averaged 17.0 fps.
- **Repeat.** Run `npm test`, `npm run body`, `npm run test:body`, `npm run body:balance` and `node tests/body-balance.mjs`. Run `npm run benchmark:body -- --joints` separately.

**Follow-up comparison.** The integrated review keeps the original modes and recordings. The delayed controller shares the same joint servos and uses sampled, quantized evidence in its outer balance loop. Compare the same pushes, stops and loaded steps in [Balance & walking](test-results/body/Physical.html#movement).

#### Review criteria

- **Compare three modes.** Reproduce the original upright aid, disable it with no replacement, then use joint feedback alone. Preserve old recordings. Let the operator see which controller acts, switch it off and override a joint without fighting hidden corrections.
- **Account for forces.** In the new mode, forbid root forces and torques from the controller, pinned feet, changes to gravity or friction, teleporting and direct state edits. Keep the same masses, collision shapes and motor caps. Separate an experimenter's measured push from the body's response. Check the applied force and torque channels through contact, flight, cancellation and restore.
- **Start small.** Stand on both soles and vary initial lean, stature, facing and arm position. Push from different directions and release. Measure tilt, pelvis height, settling time, sole slip, joint effort and whether a fall occurs. Keep stronger pushes and failures. Compare with feedback disabled under the same commands.
- **Progress to motion.** Shift weight, lift one foot, take a step and stop. Vary distance and direction. Check landing, drift, turning and recovery before relying on continuous walking. Repeat with a load and on lower friction. Include an unfamiliar combination of inputs reserved for evaluation. Report how far the body actually travels.
- **Preserve the experiment.** Save commands, measurements and controller state for replay. Compare two solver rates and more than one body. Check that looking through the spectator camera cannot change the outcome. Use a short repeatable lab example alongside headless tests. Report what still depends on assistance before merging.

**Controller disclosure.** For each controller list the measurements it reads, in which frame and at what cadence, the actuators it commands, limits, memory and override rules. Mark any ideal solver measurements. Keep fixture names, future commands, remote objects and other actors' private state out of feedback. A successful motion with precise internal sensing is useful evidence about the body. Test the effect of delayed, less precise senses separately.

### Integrated physical simulation · branch for review

Review the body, control, world and performance together on `codex/simulation-physical`. Keep successful and failed attempts together. The numbered pilot stays paused during this review. A human operator must be able to start with an unscripted room, use the same bounded controls as the experiments, see how contacts affect each participant and continue after an unsuccessful attempt. No story, account, training run or model call should be required.

- **Body and feedback.** Keep individual joint drives, limits, interruption, opposing forces and free falls. Compare delayed and ideal balance. Make gaze independent of neck movement. Compare gripping with grouped pads and with independent fingers, including the thumb. Map the visible hand and eyes to what actually moved.
- **Personal evidence and control.** Measure local contact force, location, slip and motion. Check hidden changes, timing and replay. Test a reusable corrective reach with a running clock in the [apple-room layouts](#direct-operation-in-the-apple-room), including occlusion. Keep decisions based on personal evidence separate from the privileged measurements used to grade them.
- **World and interaction.** Exercise flexible, breakable, flowing and thermal materials where they affect what a person can do. Use the same contact rules on unfamiliar geometry. Exercise carrying, interruption, release, opposing hands, passage through the palace and obstruction with the new controls. Preserve failed trials.
- **Verification and delivery.** Keep the headless and offline versions in agreement. Complete the original rate comparisons, preserve earlier recordings and remeasure one, five and ten people with sustained contact and private eyes. Provide a short route through the playable lab, replayable examples, measured limits and a clear distinction between programmed assistance and simulated effects.

| Question | Experiment | What counts as progress |
| --- | --- | --- |
| How much articulation does a task need? | Compare the current two-pad hand with an opposing thumb and independently articulated fingers. Try a pinch, brush rotation and two sticks. Extend shoulders, spine and gaze where measured reach or sight fails. | Reuse the same joint controls on unfamiliar shapes and at different statures. Check slip, opposition, skin fit, actuator cost and failure under excess weight. |
| What can the body feel? | Vary contact position, pressure, tangential slip and load while hiding the hand. Compare joint, head and touch signals at several delays. Vary gaze independently of the head. | Locate contact and correct a slipping grasp using only personal signals. Identical hidden changes stay indistinguishable until an observable consequence. |
| Can an operator adapt? | Repeat the [apple-room experiment](#direct-operation-in-the-apple-room) in the dynamic body. Move a load 3 or 6 cm, hold commands fixed, then allow correction from fresh evidence. Compare joint, wrist and pixel control. | A reusable skill improves on the fixed reach without exact coordinates, object-specific branches or an omniscient navigator. Record unsuccessful attempts too. |
| Which materials matter first? | Start with a cord or sleeve catching on a peg. Compare a rigid approximation to a flexible one. Later consider breakage, poured liquid and heat where they change a physical choice. | The interaction affects both participants, survives restore and works on another support using the same material rules. |
| What fits on the Mac? | Measure where the five-person follow view spends its frame budget. With ten people the solver alone takes longer than real time. Profile that cost separately from the private cameras. Finish the outstanding rate comparisons in resumable batches. | Preserve contact quality, eye cadence and replay. Report real time, frame intervals and idle cost. Keep long runs interruptible. |

Retain direct control throughout. Defer training, hosted decisions, social routines and migration of the original gallery until reviewed separately.

#### What works on the branch

- **A body you can operate.** The floating body offers 66 individually driven axes with two hinges and spread per digit and two coupled gaze axes. The original 38-drive version remains available. Inspect limits, positions, velocities and measured effort on the [joint map](test-results/body/Physical.html#motors) and in the lab. The private lens follows eye motion independently of the head. The torque, cancellation and override checks cover two statures and two rates.
- **Balance and contact.** The delayed outer controller samples rounded body and support estimates at 60 Hz. It can stand up, recover from a push and walk under load without the pelvis aid. Joint servos still use ideal position, speed and bias at every substep. A 12-tick delay defeated a reach and turn. A rapid backward walk fell at one rate. The slip response rescued a hidden grasp after one or three ticks of delay and failed after six. Raw readings stay separate from the operator.
- **Interaction.** Raising the receiving wrists 8 mm produced 80 consecutive ticks of shared support, including with a heavier off-centre block. An early release cut that to 36 ticks. Two loaded walks cleared different palace openings. An interruption left the cylinder short, a lattice blocked the path and a power cut dropped the load. A cord can catch on a sliding peg. A seam can break during a lift or on impact. A warm object can prompt release. A hand can tip liquid into a moving bowl.
- **Hands.** In seven [matched comparisons](docs/physical.md#hands-and-gaze), both hands lifted the ordinary loads, including a 2.5 kg cylinder, and failed on the 11 kg overload at both base rates. Bringing the wrist up close before extending prevented a desk strike. Independent digits allowed a fingertip pinch, brush rotation and different contacts on two sticks. The measurements do not show a general increase in strength.
- **First-person control.** [196 recordings](test-results/body/Physical.html#eyes) compare direct joint commands, wrist targets and an eye pixel. A fresh aim corrected visible 3 and 6 cm shifts. Behind a blind, all 80 input ticks matched the stationary control and the reaches missed. Of 18 trips around furniture at each rate, the fixed approach placed 3 loads at each, a revised approach placed 17 and 15, and shorter strides with adjusted aim placed 18 at both. The separate [retry after a miss](docs/physical.md#recovering-after-a-miss) placed only 1 of 6 at 720 Hz and 5 of 6 at 1,440 Hz. The operator uses a supplied colour and an assumed detour. It has no general navigation or object recognition.
- **When a sleeve blocks a pixel.** In the 6 cm retry the chosen landing pixel fell on the person's own sleeve. [Four additional checks](docs/physical.md#why-the-pixel-placement-failed) compare the current image with the one before the grasp. Redirecting just the placement pixel let the person set the load down at both rates. The two 3 cm controls ended in exactly the same state as before. The original failures stay available.
- **On this Mac.** Following one of five detailed people at 1080p averaged [23.1 fps](docs/physical.md#performance) with a 720 Hz base and 30.5 fps at 480 Hz. The latter changes the physical step and still misses some frame deadlines. Keep the 720 Hz reference. The 38-axis joint model averaged 36.0 fps following one of five. Ten people exceeded the budget in all modes.
- **Original controls.** All 873 files in the completed control sweep matched a clean run of the merged balance implementation byte for byte. All 436 restores matched. At 720 versus 1,440 Hz, 52 of 54 setups met the original limits. At 480 versus 960 Hz, 53 did. Both unstable trays remain in the [review](docs/body.md#completed-control-sweep).
- **Limits.** These are simplified joints and contacts with finite motor strength, an authored gait and assisted reach. Clothing remains visual. The cord is a chain of short links, seams must be defined in advance and the heat model has no injury. The same liquid mass reached the wide receiver at both spatial resolutions. The small receiver caught 52–124 g, so spill amounts are approximate. Keep these cases available for future checks.

**What still needs work.** Test the rate-sensitive grips and falls on new geometries before relying on small differences in force or placement. Compare joint ranges, strength, foot support and grip forces with measured human movement. Move the remaining ideal state feedback behind measurable sensors. Profile native contact solving and camera readback before increasing the number of full bodies. Keep the successful and failed controls available.

**Repeat.** Run `npm test`, `npm run body`, `npm run test:body` and `npm run test:physical`. On a machine with [the evidence](docs/physical.md#rebuild-the-evidence), run `npm run body:review` and `npm run test:review`. Use one measurement job at a time. The [walkthrough](test-results/body/Physical.mp4) is optional.

### Original comparison protocol

Build one small room with a measured floor, a desk and interchangeable loads. Keep the [existing drop and restore check](tests/palace.test.ts) as a control. Start with a passive pendulum and a force-limited articulated arm on a fixed support. This isolates contact from the difficulty of standing. Then put the arm on a movable base to expose recoil. A fixed base can absorb momentum, so record its reaction too.

| Trial | Change one thing | What to measure |
| --- | --- | --- |
| Drop a block | Height, then material | Time to impact, rebound, penetration, rest height and drift |
| Push at the centre, then off centre | Contact point | Translation, rotation, impulse and reaction at the arm |
| Repeat the same drive | Mass, then friction | Slip onset, distance, motor saturation and work |
| Meet a fixed barrier | Place it in the path, then remove it | Whether the joint stalls at its limit and recovers without passing through |
| Interrupt during contact | Cancel before, during and after impact | Motion already imparted, residual force and duplicate effects after restore |

Run the current driven implementation where applicable. Compare a dynamic version using Rapier with a small MuJoCo prototype using the same dimensions, masses, starting poses and timed inputs. Record differences in actuator models, friction and stepping. Compare simple cases to analytical expectations. Set tolerances before evaluating more complex scenes and repeat at a smaller time step. Report unsupported cases explicitly.

**Decision to bring back.** Show matched footage, force and position traces, failed trials and a short recommendation. Include stability, cost per simulated second, save and restore, joint control, headless execution and the path to the Mac viewer. Identify what a native backend would mean for the double-clickable offline build. Review this evidence before committing the full body to an engine. A small comparison is enough to make this decision.

### What the rest of the project can depend on

- **World.** Use metres, kilograms, seconds and radians. Document axes, local frames and the unit of each control. Keep one simulation clock. Preserve the current 60 Hz outer tick for comparison and allow finer physics steps. Rendering, camera movement and a slow operator cannot advance the world independently.
- **Body.** Enumerate every simulated joint and degree of freedom. Expose parent and child segments, axes, rest pose, range, position, velocity, actuator limits and measured effort. Distinguish passive, coupled and directly driven axes. Map the physical skeleton to the [art rig](character/README.md) explicitly. Keep garment, facial and hair controls separate where they have no physical counterpart.
- **Commands.** Allow direct bounded effort and compliant position or velocity targets where supported. Specify start tick, duration, expiry and cancellation. Let a controller coordinate several joints and yield selected joints to a manual command. Show which controller is active. A direct command can fail under load. Pose editing and teleporting belong to fixture setup.
- **Senses.** Keep exact solver state in the developer inspector. Give an inhabitant time-stamped eye images with occlusion, local sound, joint position and motion, effort, contact location and pressure, head rotation and acceleration. Record sample rates and delays. A pixel refers to the exposure in which it was seen. Only fresh evidence can update a moving target.
- **Replay.** Record starting state, engine version and settings, commands, controller state and sensor timing. Restore just before and during contact. Check repeatability within a version and compare outcomes within stated tolerances across engines. Keep the original [gallery](README.md) and its recordings usable while the new body is experimental.

### Build outward from the first experiment

| Work | Scope | Demonstration for review |
| --- | --- | --- |
| Physical rooms | Separate visual meshes from colliders. Give objects shape, mass distribution, friction and supports. Model a sliding leaf with travel limits and a hinged lid with a stop. | Push with a hand and a loose tool. Obstruct the slide with a second object. The remaining opening must agree in collision, vision and hearing. |
| Articulated body | Start with pelvis, trunk, head and limbs. Add wrists, fingers, toes, neck and gaze as the tests require. Inspect segment masses, joint limits and self-contact. | Drive one joint at a time, disable the motors and let the body settle. Compare the rendered pose, colliders and eye positions at two statures using the same furniture. |
| Balance and walking | Separate replaceable posture, weight shift, stepping and recovery controllers. Support a free-moving pelvis and contact through the soles. | Stand, turn, step sideways, sit and rise. Repeat the push on different footing. Measure foot slip and recovery steps. A sufficiently large disturbance should be able to cause a fall. |
| Hands and tools | Coordinate reach, finger closure, grip force, two-handed support and release. Track physical support separately from a label saying who carries something. | Lift a cylinder and a flat object, carry a loaded surface, then pass it between two bodies. Vary grip, mass and release timing. Allow slips, competing grips and drops. |
| Whole scene | Combine movement and manipulation in the measured palace with independent bodies and private sensors. | Move a load through a doorway, stop partway and resume. Repeat with a different layout and an unexpected obstruction. Keep the same motors and record where control failed. |

For each demonstration, save the scene and input sequence, include a failed attempt and repeat with a different object or body. Label any assistance such as pathfinding, automatic fixation, grip constraints or balance control. Show what changes when that assistance is disabled. If a capability is missing, keep completed physical effects and log the gap for developers.

### Review the whole simulation

Run physics checks without graphics and repeat with offscreen eyes and the spectator enabled. Compare command timing and physical results. With words fixed, vary one visible cue and then hide it as in [two gates](docs/two-gates.html). Check the complete personal input, available actions and timing. Inspect a close-up and a courtyard view for foot sliding, hand contact, cuff clearance and agreement between the eyes and the rendered head.

Repeat the [performance checks](README.md#local-development-and-verification) with one, five and ten bodies. Include sustained contacts and moving loads. Report physics time, eye rendering, frame times and simulated seconds per wall second separately. The initial target is real-time simulation with five figures at 30 fps at 1080p. Record where that fails before reducing fidelity.

### Direct operation in the apple room

The [manual layouts](src/content/practice.ts) and moving-target controls are available in the lab. The [operator comparison](docs/physical.md#what-the-operator-was-given) on the physical branch uses the same personal input boundary for joint, wrist and pixel trials. Leave the choice of decision model for later.

Could an agent develop its own skills by operating a body directly? On `codex/apple-room` at `66e13fa`, a Codex operator used first-person images, body-relative steps and pixel targets. After a failed reach it walked around the table, revised its hand selection and grasped the apple. The operator knew the layout, the clock paused between commands and existing controllers handled navigation and joint movement. This leaves independent exploration and continuous control open.

Run `node tests/room.mjs` for the original visual and occlusion checks. Its recording stays intact. The MuJoCo [recordings](test-results/body/Physical.html#eyes) use the following protocol.

1. Give the operator only the private feed and body controls. Start with the recorded layout, then change the object, starting orientation and room separately. Withhold the layout and spectator view.
2. Compare direct joint commands, coordinated hand targets and the existing pixel skill on the same task. Record which movements the operator chose and which the controller supplied.
3. Hold the skill fixed for the first attempt in each unfamiliar room. Save any revision separately and test it again in a fresh room. Measure missed reaches, retries, time, drops and successful transfers.
4. Repeat with a running clock and delayed commands. Move the object while the operator is deciding, then repeat behind a screen. Preserve the attempt at the old position unless the operator receives evidence and corrects it.

This tests how much coordination an operator needs and whether a skill transfers. Defer the choice of a consciousness architecture.

## Earlier work and paused roadmap

**Project status.** Milestones 1–4 and 5A–5C are complete. The [gallery](README.md) and [headless checks](tests/perception.mjs) use the same physical world and private evidence. The [milestone 4 results](docs/milestone-4.md) cover 62 real-model trials and a separate ten-trial comparison. [5A](docs/milestone-5a.md) tested working memory. [5B](docs/milestone-5b.md) verified a one-time spoken request and interrupted work on a paused clock before [5C](docs/milestone-5c.md) repeated the interruptions during live inference. [Milestone 6](docs/milestone-6.md#results-and-limits) includes the consolidation originally discussed as 5D. Its implementation and matched trials are complete. The Codex Pages linked below are background references.

| Milestone | Evidence of success |
| --- | --- |
| 1 · Complete | A rigged consort walks through the gallery and takes a pouch. |
| 2 · Complete | Two bodies can act at once, interrupt a reach and compete for one object without a story or model calls. |
| 3 · Complete | Private images, hearing, touch and body state feed a local attention filter. The hidden variants tested produce identical inputs. |
| 4 · Complete | One autonomous character interprets private evidence and acts through her own body. |
| 5A–5C · Complete | She maintains an intention and responds to interruptions while the world keeps moving. |
| [6 · Complete](docs/milestone-6.md#results-and-limits) | One character uses the same architecture across experiments, recalls earlier experiences and pursues intentions while acting. |
| [7 · On hold](#7-embodiment-and-consciousness) | Matched trials show how body feedback and command timing affect one character’s actions. |
| [8 · On hold](#8-multiple-autonomous-characters) | Characters act together on a shared clock while keeping their evidence, intentions and memories private. |
| 9 · On hold | An ordinary day at court sustains independent activity with a distinct cast and richer visuals. |
| 10 · On hold | The optional conspiracy supports first-life wins, regression, saves and replay. |

Start with the [agent design](#how-a-character-experiences-the-palace) for the reasoning behind the tests. Review [milestone 3](#3-give-every-agent-an-actual-view-and-local-hearing--complete) with recorded commands and [milestone 4](#4-test-one-autonomous-character) with the matched trials below.

[Project brief](https://chatgpt.com/space/page_ba98674736a88191b25773f36f8cdce4) · [Research and technology](https://chatgpt.com/space/page_6acaec8a2500819197a752e835381c40) · [Art and animation](https://chatgpt.com/space/page_3346e838e9e4819193a32babb4ae7063) · [Working instructions](AGENTS.md)

## How a character experiences the palace

A character can hear a sound without identifying it, see a gesture without attending to it and remember a claim without believing it. The viewer can inspect all three distinctions.

### What belongs where

| Part | Responsibility | Example |
| --- | --- | --- |
| World | Track time, spaces, bodies, movement, contact, sound and consequences. | A door can block a view and muffle a voice. |
| Places and objects | Define geometry, possible interactions, state and attachment points in reusable data. | A case can open and hold a fan, a seal or a letter. |
| Characters | Keep separate dispositions, needs, commitments, relationships, observations, beliefs and memories. | An attendant knows a shortcut and may lie about it. |
| Actions | Turn a free-form intention into interruptible, validated acts. | “Speak privately” might mean waiting for someone to leave, closing a door or inviting a friend to walk. |
| Scenario | Optionally supply starting conditions, motives, pressures and endings. | An upcoming inspection can create urgency. It does not prescribe a culprit’s next move. |
| Run and viewer | Record actions and evidence. Enable inspection, replay, saves and optional regression. | A spectator may learn a secret the protagonist never discovers. |

### How agents improvise

Let them invent plans, alliances, lies, etiquette and uses for objects. Start with a small set of reusable actions such as moving, turning, pointing, speaking, whispering, examining, opening, taking, placing, offering, accepting and waiting. A character can combine them, abandon a plan or interrupt another action. No script has to predict the combination.

**Combine existing physical capabilities.** Agents can propose any intention in their own words. The agent translates it into actions with targets, positions and timing. The simulator validates each step as it happens. Only the simulation’s rules can change physical state. No model referee invents an outcome.

Give objects properties that allow surprising uses. A portable item has a size, weight and grip. A container has space, an opening and visibility rules. A door changes routes, sight and sound. A character might place a bronze incense burner in the arc of a closing door. If the door meets it and cannot push it aside, the door stays ajar. Moving the burner lets the door close again. The same rule applies to other obstructions.

**Social freedom.** Let people ask, bargain, lie, refuse, teach, cooperate and break promises in their own words. A character can choose to violate etiquette and risk consequences. A command or a promise never forces another character to obey.

**Missing capabilities.** Distinguish a physical failure from an effect the engine cannot yet simulate. Preserve completed actions, stop at the unsupported step and let the agent replan using only available evidence. Record the gap for developers. Avoid turning a missing rule into a false memory about the world.

**Adding something new.** A new fan needs art and data for an existing portable object. A new room needs geometry, entries, sight barriers and sound transmission. A genuinely new ability, such as writing, needs one reusable rule, its observable effects, a motion and a test. Invitations, orders and forged notes can then use that same ability. Keep the core free of special cases for named people and props.

### From a picture to a reach

Suppose she sees a corner of paper under a table. Let her point anywhere in the picture, including at empty space. [RoboPoint](https://arxiv.org/abs/2406.10721) demonstrates image points for spatial tasks. [MolmoAct](https://arxiv.org/abs/2508.07917) explores depth and motion paths. Neither establishes the precision of our chosen model. Try a single point first.

1. The model requests an attempt such as `{"action":"reach","frame":42,"uv":[0.62,0.78],"hand":"right"}`. Coordinates run from the top left to the bottom right of that private frame. No catalog of recognized objects is required.
2. Use the recorded camera and visible depth to locate the first surface at that pixel. Keep geometry IDs private. A point on the table edge hits the edge. Never snap through it to the paper. A point can also guide a closer look or a placement.
3. A controller chooses a feasible posture and approach. Check occupied hands, reach, grip, obstacles and current contact. If the paper moved, she may miss or look again. A remembered point gives no tracking through walls. A blind reach can discover something by touch.
4. Return what she sees and feels, such as fingertips brushing wood. She may crouch for a clearer angle. Record aiming error, blocked motion and failed grip separately for developers.

### How much of the body to model

The original pilot gives the character control over goals, gaze, stance, hands and tools. The simulator will also expose lower-level joint controls. Let a motion controller coordinate joints and retain the simulator's authority over contact. [SayCan](https://arxiv.org/abs/2204.01691) is a precedent for separating a planner's preferences from what a skill can actually execute. Start with the smallest physical detail that changes a meaningful choice.

**Knitting and crochet are a design test beyond the pilot.** A hand animation can convey routine work. If she needs to drop a stitch, lend a needle or undo a row, persist the yarn path, live loops, tool occupancy and tension at a useful resolution. Try operations such as catching yarn, drawing it through a loop and transferring a loop. A hook and needles support different operations. Learned routines can sequence them and pause between stitches. [Machine knitting research](https://csd.cs.cmu.edu/sites/default/files/phd-thesis/CMU-CS-21-140.pdf) offers a way to think about loops. Whether one representation works for both crafts needs testing. New material behavior still needs programming.

### Attention between decisions

Keep the body moving and local senses sampling while the reasoning model is idle. [VideoLLM-online](https://arxiv.org/abs/2406.11816) studies deciding when to respond to streaming video. Our cheaper approach to test uses local checks and a short buffer of private frames. Rendering locally still costs GPU time. Only selected frames go to the model.

- Track changes in the actor's own view, audible onsets, touch, discomfort and progress toward her goal. Account for camera motion so walking does not trigger constant calls. Keep a periodic look for quiet or stationary details. A character can deliberately watch a doorway or inspect her sleeve.
- Let repeated sensations fade in priority. Cloth resting on a wrist can recede while a snag interrupts. Cold can build slowly until she shivers or has time to notice it. A focused task can raise the threshold for peripheral motion. Keep physical consequences running even when she pays no attention. These are design hypotheses inspired by [habituation](https://pubmed.ncbi.nlm.nih.gov/18854219/) and [inattentional blindness](https://pubmed.ncbi.nlm.nih.gov/10694957/).
- Combine simultaneous cues into one decision. Use short first-person descriptions for felt changes, such as “a tug at my left cuff”. Leave the cause open. Keep raw sensor history separate from what she reports noticing. A full image may still reveal an unattended detail. Test peripheral resolution if this proves important.
- Save the current goal, unfinished step, last confirmed effect and reason for pausing. A greeting can interrupt a delivery. After answering, she can check her hands and resume, change plans or abandon it. Revalidate late replies against the current action and life. [Inner Monologue](https://arxiv.org/abs/2207.05608) explores replanning with feedback. [Human interruption experiments](https://pubmed.ncbi.nlm.nih.gov/19102614/) suggest testing how long or demanding interruptions affect recall.

## 1. Consort and gallery · complete

Commit `74a122a` contains the [approved sheets](references/README.md), [editable character](character/README.md), [interactive gallery](README.md) and eight portable clips. Run `npm test` and open the [offline gallery](output/protagonist/The-Crimson-Sachet.html). The saved rehearsal remains available for art review.

The [four-landmark sight check](src/study/senses.ts), [fixed stand](src/study/plan.ts) and [original controller](src/study/actor.ts) belong to the art study and its regression tests. The default gallery starts with empty queues. Room layouts and optional command sequences live in [content](src/content/recordings.ts).

## 2. Build a world that runs without a story · complete

**Verified with recorded commands.** Run `node --test tests/geometry.test.ts tests/world.test.ts` or `npm test`. The [two rooms](src/content/storage.ts) supply different furniture positions, a folded fan and a jade seal. The [same world](src/world/world.ts) runs both at 60 ticks per second with independent queues. [Contact](src/world/contact.ts) resolves on the first tick reaching the grip phase (tick 73 for a 2.25 s reach). The item location is the sole record of ownership. Ties use the order of bodies in the setup. JSON restores on both sides of contact agree with the uninterrupted run.

The [geometry tests](tests/geometry.test.ts) cover support and the swept lid. The [world tests](tests/world.test.ts) also cover collisions, cancellation, simultaneous grabs, sliding doors, interrupted delivery, stale responses and unsupported steps. Shapes are rigid, axis-aligned envelopes. Walking uses a fixed floor plan with local checks for doors and people. A blocked actor can stop and replan. Flexible objects and full cloth dynamics are outside this milestone. The [rig tests](tests/body.test.ts) verify both loads at contact and the moving grip on the lid. The [visual tests](tests/privacy.mjs) compare the second actor’s images of an empty case and a full one. Both rooms passed.

Use the [measured gallery](src/core/plan.ts), two stand-ins, two destinations, a movable prop, a surface and an openable container. Give each actor a body, gaze, hands and its own command queue. Allow simultaneous movement and interrupted actions. Keep time, collision and possession authoritative in one headless process. A fixed controller is sufficient to test the mechanics.

**Proof of reuse.** With no story loaded, have one actor put away a fan and another look for it later. Repeat with a different object and room layout by changing content alone. A closed case hides its contents. A canceled reach changes nothing. Two actors taking the same item yield one owner. Replaying a save across contact preserves that result.

**Test a use nobody scripted.** Place a rigid object across the rim of the case. Its lid should stop at the obstruction. Move the object clear and try again. Change its name or appearance while keeping its physical properties fixed. The result should stay the same. No special action for jamming a case is needed.

## 3. Give every agent an actual view and local hearing · complete

**Verified locally.** Run `npm test`, then `npm run test:perception`. Open `test-results/senses/review.html` for the paired views and `test-results/senses/comparison.json` for decoded pixel counts, decision times and projection errors. For manual inspection run `npm run bundle` and open `dist/Palace.html`. The [browser checks](tests/browser.mjs) exercise the same controls and JSON replay with networking disabled via `npm run test:browser -- --offline`.

- [Each observer](src/perception/run.ts) has a separate history. [Eyes](src/perception/eyes.ts) renders 448 × 280 images from the animated head in a shared offscreen renderer. [Private aiming](src/perception/actions.ts) uses the recorded visible depth. The table edge, sleeves and the other person obstruct the ray. The two moving trials preserve the original point, so removing the object causes a miss.
- [Sensors](src/perception/sensors.ts) collect local speech, other sounds, touch, body state and temperature. [Attention](src/perception/attention.ts) selects evidence even when decisions are infrequent. The [adapter](src/perception/adapter.ts) can change how a tug is expressed without changing the selection. [Evidence and testimony](src/perception/evidence.ts) retain separate sources.
- In the two-gate trial, the decision at tick 50 includes the gesture at tick 20. Reversing the gesture changes only that earlier image. Behind silk or facing away, raw streams and full inputs match. The masked bow, late arrival, hidden identity and closed cases also match. The [door trial](tests/hearing.mjs) distinguishes words, a voice alone, silence and speaker recognition. Spectator cutaways, closing the gallery and reopening a recording preserve the evidence.

**Review boundary.** These are recorded actions and deterministic sensory checks. Hearing uses attenuation thresholds, attention uses image changes and cue timing, and touch uses discrete signals. The results establish what the input contains. They leave model interpretation, autonomous decisions and hosted cost measurement for milestone 4. No inference or training ran.

### Keep sensory updates independent of model calls

From milestone 2 onward, time-stamp physical changes on the simulation clock. In milestone 3, derive a private stream of observations for each character. Let each sense update at its own pace, even while the model is idle or a reply is pending. A touch can arrive between visual samples without forcing a new image or a decision.

1. **Sensors** record the time, sense and available evidence, such as a first-person frame, an audible phrase or the location, direction and strength of a tug. Keep hidden causes and world identifiers out of this stream.
2. **Attention** selects evidence from a short private history and decides when to request a decision. Keep that selection separate from what the character later remembers or infers.
3. **The model adapter** packages the selection and personal context for the chosen model. Only this layer turns a touch into words like “a light pull on my left cuff.” A future adapter could use native audio or learned sensory embeddings if supported. The pilot requires neither custom training nor a shared embedding.

### First model input

The proposed input to a vision-capable model combines a first-person image, a transcript of audible words, sound cues, the character’s own state and a few relevant personal memories. The simulation computes what could reach the senses. Each agent decides what it noticed, what it means and what to do. Think of a slight bow that might be respect, mockery or an attempt to hide a smile.

- **Images.** Render from the eyes using the head pose, field of view, lighting and occluders at the observation time. Keep walls, screens, sleeves and people in the way. Exclude spectator cutaways, nameplates, selections, debug layers and hidden object labels. Use one shared offscreen renderer for all actors, sampling separate views.
- **Timing.** Start with one small current image per substantive decision. Retain a second time-stamped view when a brief visible gesture would otherwise be lost. Sample from the actor’s own observable changes and periodic attention checks. Group repeated cues. Looking more closely can require turning, approaching or taking time.
- **Hearing.** Derive sounds from world actions. Apply distance, loudness and barriers. Separate hearing a voice, understanding words and recognizing a speaker. A noise behind a wall gives at most a rough bearing.
- **Context.** Supply known places, personal goals, carried objects, current activity and the current private image. Accept image points without requiring object names. Keep any remembered references local to the character. Never supply a global object list, exact unseen positions, a pointing target, someone else’s intent or an omniscient summary.
- **Memory.** Keep the original evidence separate from interpretation. Record time, source and uncertainty for observations, testimony, guesses and past lives. A suspicion can be wrong. Remembering yesterday’s location cannot establish today’s contents.
- **Headless operation.** Run the world without a viewer. Visual agents still need images, so a local worker can draw selected world snapshots offscreen. Fully graphics-free tests use fixed actions or recorded observations. A missing visual feed must be explicit. Never silently substitute world truth.
- **Replay.** Save time-stamped decisions, effects, witnesses and the private evidence supplied to each model, including the selected frames or a reference to them. The viewer can inspect that historical view and the wider scene without new inference. Keep raw prompts and credentials out of the replay.

### Tests before inference

[Try the two-gate illustration](docs/two-gates.html) to compare four views without running a model or simulation.

| Change just one thing | Expected result |
| --- | --- |
| Replay a recorded private stream through the initial adapter and a test adapter that retains structured touch data. | With fixed actions, both select the same frames and sensations at the same decision times. Only the encoding changes. Neither adapter needs access to the world or a live model. |
| An attendant says “This way” and points left or right. | The private images differ. The words, available actions, target order and timing stay the same. |
| Repeat behind an opaque screen with identical sound. | Images, text, target references, attachment metadata, frame count and decision triggers match. No answer leaks. |
| She gives a brief signal between two decisions. | A witness facing her can receive the earlier image. A person looking away receives no image of that signal. |
| An actor opens a door or lowers their voice. | Different listeners may hear the words, a voice alone or nothing. |
| A witness later describes what happened. | The listener can remember a claim without acquiring the witness’s view. |
| Move the spectator, hide the roof, close the browser or replay. | Under the same timed inputs the agent evidence and world events agree. |

**Additional checks with recorded inputs**

| Situation | Check |
| --- | --- |
| Aim at paper, the table edge and empty floor. Move the paper during the reach. | Test projection separately from grasping. Repeat with an unfamiliar object and a moving camera. Check for invisible tracking. |
| Keep a sleeve resting on the wrist, then tug it. Let cold increase during focused work. | Record which cues interrupt, which accumulate and what remains available on deliberate inspection. |
| Interrupt a delivery before and after contact. Move the recipient while the actor is speaking. | Check resumption, cancellation, stale replies and exactly one transfer across save and replay. |
| Lower the eyes briefly during a bow. Hide the face while keeping hands and speech fixed. | Only visible evidence changes. A late arrival may see the result alone. |

Also test blind action requests, failed paths and hidden identities. Changing an unobservable fact must not change any agent-facing output. Compare decoded pixels in matched renders and the rest of the serialized input. Keep the simulator’s audit log separate.

## 4. Test one autonomous character

### Implementation and checks

- The [host](host/__main__.py) pauses one offscreen TypeScript world while a [decision](host/decision.py) is pending. The [controller](src/agent/controller.ts) accepts body-relative movement and points on delivered frames. The same world handles contact, unsupported actions, ownership and timing. SQLite records requests by digest, private inputs, validated replies and measured usage. The optional [local stream](host/events.py) exposes completed receipts.
- Follow the [setup and commands](README.md#one-autonomous-witness). Run `npm run test:perception`, `npm run test:experiments`, `npm run test:host -- --full` and `npm run experiments` before using the subscription. Open `test-results/experiments/review.html` to compare the recorded controls. The provider input check covers 30 gate requests. The offline replay check reconstructs the inputs, physical outcomes and witness archives from saved decisions.
- **Recorded perception.** The witness received images at ticks 10, 40 and 70. Reversing the point changed only the middle image. On the test Mac this changed 4,320 pixels while standing and 3,248 while walking. The glance changed 735. Behind silk, reversing either motion left every input field and pixel identical. A knock behind the listener at tick 73 left the front image unchanged. With the same recorded gaze, changing a partly concealed object’s colour affected 360 pixels at 448 × 280 and 1,360 at 896 × 560. Fully covering it reduced both counts to zero.
- **Recorded action.** Known image aims reached the sheet within 1.7 mm of its top centre in both positions. Changing only reach or lifting capacity separated failure to approach from failure to grip. Two different unnamed objects were each grasped and moved more than 15 cm. These are calibration results from supplied commands.
- **Real model.** Through the local subscription wrapper, `gpt-6.3-astra` passed both known images. In the [baseline and comparison](docs/milestone-4.md), it reported and cited all 16 visible points but crossed the indicated gate in only six baseline trials. With the same eight uncaptioned inputs, listing action fields in order raised crossings from three to eight. The model also turned toward a knock with this instruction. It grasped both sheets and moved two unfamiliar objects by 18 mm and 238 mm.
- **Review boundary.** The character inferred a direction from every visible incidental glance. One correct guess through silk was inconclusive. The smaller move left 71.5% of the original footprint covered. The experiments isolate paused decisions and leave sustained attention and interruptions for milestone 5. Review `test-results/autonomy/review.html` and verify the existing baseline with `npm run experiments -- --replay`. The [run guide](README.md#one-autonomous-witness) covers the follow-up, new live runs and their quota.

### Experiment design

**Can she notice something and act on it?** Start with generous private evidence. Use recorded commands for everyone else. Pause the simulation clock during inference initially to isolate perception and action from response delays. Request an action, optional speech or gesture, a short intention and supporting evidence references. Record images, calls, retries, latency and reported usage from the first trial.

The proposed host uses Python, SQLite and a local FastAPI event stream. Use Three.js for the viewer and offscreen views, with the existing motion and rig code. Reuse one layout and action timing definition. Check movement and contact against recorded TypeScript fixtures before transferring any world authority. Use a single simulation clock for the scene.

First check one known image through the Pi-based wrapper in `~/dev/openai-subscription-wrapper`. Change only a visual cue and verify the answer follows it. The installed SDK supports image inputs and the wrapper forwards arguments. Its existing live test covers text only. Confirm image support with the configured model. Do not switch billing routes automatically.

Compare three forms of input on matched scenes with the same model and decision budget. Try dialogue and local facts alone, then add the actor’s image, then test the image with a short account of visible cues. Keep any description grounded in that view and count its cost. Only the image may carry the direction in the two-gate test. In the separate description trial, label what extra information the caption gives away.

Score recognition separately from the resulting choice. Repeat both directions with and without a screen. A missed signal is different from noticing it and choosing to disobey. Allow uncertainty. One correct guess through the screen is inconclusive. Repeated accuracy above chance calls for an investigation.

- **Walking and attention.** Repeat the pointing trial while walking. Include frames before, during and after the gesture from her own view. Compare a deliberate point with incidental motion. Record whether the cue was present in the input, reported by the character and acted on.
- **Looking and listening.** Try a sound behind her and a partly concealed object. Can she turn toward the sound or choose to inspect a detail? Compare the ordinary image with a higher-resolution view from her chosen gaze, preserving occlusion.
- **Acting.** Let her find and move an unfamiliar object without supplying its name or coordinates. Score where she aimed on the paper task separately from whether the hand reached it and the grip succeeded.

**Review.** Save matched trials with the inputs, decisions and physical outcomes. Use these results as the baseline for milestone 5. If she misses a gesture even with the relevant frames supplied, investigate image quality and recognition before tuning attention.

## 5. Sustain attention and intentions over time

### 5A. Working memory and continuity

**Complete.** The [host](host/trials.py) compares the current view, earlier views alone, [bounded working memory](host/memory.py) and full private history. Only the current image is actionable. The [review](host/continuity.py) compares each completion report to the state before the action and scores the resulting placement independently. New trials include the action field order by default. The two original milestone 4 runs still replay exactly.

**Reproduce.** Follow the [run guide](README.md#working-memory-across-decisions). Run `npm test`, `npm run test:perception`, `npm run test:experiments`, `npm run test:host -- --full` and `npm run memory` offline. Open `test-results/memory/review.html` and verify the local recording with `npm run memory -- --replay`. A fresh `--live` run consumes subscription quota.

**Observed.** In [four matched sets](docs/milestone-5a.md), working memory preserved her chosen destination and she recognized completion in all four. Earlier images alone matched that result. With the current view alone, she finished holding the item in all four, once undoing a clear move. On the longer exchange, full history and bounded memory both supported recognition. The study kept the goal available throughout. Later studies below cover interruption, competing obligations and inference while the clock advances.

Keep the clock paused during inference. Start new autonomous runs with the [schema-derived action field order](host/decision.py) enabled by default. Keep the original milestone 4 baseline and its separate field-guide comparison reproducible with their original instructions.

Carry forward a short private record of the character’s own intention, relevant observations and earlier views, attempted actions and perceived outcomes. Let her remember where she saw an item and what she meant to do with it even after it leaves view. Keep guesses about identity distinct from observations. Let her revise a plan when circumstances change.

**Check.** Repeat the green box task with and without working memory. Hold the action instructions, starting scene, goal and decision budget fixed. Give no suggested destination. Compare the chosen destination across turns, final displacement, overlap with the original footprint and whether she recognizes completion. Then try a longer errand. Save the evidence and decisions for offline review.

**Optional later comparison.** Try tool calls alongside the current structured action replies. Keep the same private evidence, capabilities and simulator checks. Compare invalid requests, intention and action agreement, task completion and cost. Keep the interface fixed during the memory experiment.

### 5B. Persistent intentions and interruptions

**Complete on the paused clock.** The [actor](host/plans.py) can keep, revise or decline an obligation and decide what to do with a paused movement. A request enters once through local hearing. Notes cite private sources. The [review](host/delivery.py) checks progress against the transfer audit and recipient position. It keeps premature claims, blocked attempts and repeated transfers distinct.

**Observed.** In [18 real-model trials](docs/milestone-5b.md), she delivered and recognized completion in all ten clear cases. All four blocked trials ended with the parcel in hand. In all four departures she left it unattended and reported completion. No parcel transfer repeated. The request admits different interpretations, so leave judgments about fulfillment to the characters. Six decisions per trial, two independent starts and a short reach limit these findings. The clock still paused during every request.

**Reproduce.** Follow the [delivery guide](README.md#interrupting-a-spoken-errand). Run `npm test`, `npm run test:perception`, `npm run test:experiments`, `npm run test:host -- --full` and `npm run delivery` offline. Open `test-results/delivery/review.html` and run `npm run delivery -- --replay` against the local study. A fresh `--live` run uses subscription quota.

Keep the simulation paused during inference. Have someone ask her once, aloud, to make a delivery. If she accepts, let her retain the obligation in her own memory without repeating it in the goal field. Interrupt the delivery with a second obligation before and after contact. Let her save unfinished work, pursue a temporary goal and decide when to return. Repeat with the destination blocked or the recipient gone.

**Check.** Can she recall the original obligation without a reminder, distinguish completed steps from pending ones and resume, revise or abandon the errand without repeating a transfer?

### 5C. Continuous attention and inference

**Complete on the moving clock.** The [host](host/attention.py) advances physical time during inference and replays measured waits offline. [Private motion detection](src/perception/watch.ts), [scheduling](src/agent/scheduler.ts) and [pending decisions](src/agent/pending.ts) separate sensing from requests. Intervening speech and a brief view can outlast the rolling history. A reply uses the original projection and must still match its actor’s life and activity.

**Observed.** In [53 real-model trials](docs/milestone-5c.md) 56 of 185 replies were stale. Both moved targets escaped the original reach. All eight interruptions arrived during live inference. She recognized all five clear deliveries, kept both blocked parcels and again claimed both unattended placements were complete. No transfer repeated. At four images per scene local attention supplied three of five cues and periodic sampling supplied two. Local attention spent its budget before the follow-up question. The 68 shifted-cue controls test timing only. This remains one autonomous actor with recorded partners.

**Reproduce.** Follow the [run guide](README.md#reasoning-while-the-clock-runs). Run the 5B checks plus `npm run test:continuous`, `npm run continuous` and `npm run continuous:phases` offline. With saved records, run `npm run continuous:recorded` for the original actions and `npm run continuous -- --replay` for measured decisions. Inspect `test-results/continuous/review.html`. A fresh `--live` study consumes subscription quota.

**What changes when the world keeps moving while she thinks?** Replay the milestone 4 tasks with recorded delays, then measured model latency. Compare simulation speeds. Keep sensory sampling, local attention updates and hosted reasoning requests separately scheduled and counted. A periodic observation need not cause a call.

- Let her set attention priorities, continue a task, remember an obligation and reconsider a goal without an external prompt. Use only private evidence to detect relevant changes. Test motion compensation and newly revealed areas against the walking baseline.
- Allow one outstanding request per actor. Retain its image projections until resolution and preserve important intervening evidence for reconsideration. Check freshness before applying replies. Aim at the original point even if the object has moved.
- Delay a reply beyond the current three-second history. Speak during the delay and move the target. Check that the words remain available and stale actions cannot transfer an item. Repeat the 5B interruptions while inference is pending.

**Review.** Compare periodic sampling and local triggers at equal image budgets in quiet, busy and conversational scenes. Measure missed cues, unnecessary interruptions, response time, resumptions, stale replies, render time and cost against milestone 4. Five people making 10–20 decisions each would use 50–100 current images per life, plus earlier frames. Treat this as an estimate. Measure what believable behavior requires.

## 6. A continuous private life

**Complete · 25–26 December 2026 UTC.** A single [character](host/character.py) keeps a [private history and notebook](host/life.py) across stateless decisions. She can [read privately](host/mind.py) as the world moves. One final response can speak, revise a plan, change movement and set a reminder. A late stop can fail independently. The simulator retains completed contact.

**Reproduce.** Follow the [setup and checks](README.md#a-continuous-private-life). Run `npm run test:court`, `npm run court`, `npm run court:scale`, `npm run court:timing` and `npm run court -- --replay` without a subscription. Open `test-results/court/controls/review.html` for the 50 recorded controls. The [results and limits](docs/milestone-6.md#results-and-limits) cover the 45 hosted trials, comparison with 4–5C, and checks on all 161 earlier recordings.

**[Review fixes](docs/milestone-6.md#review-changes-after-the-first-study).** New errands use a configurable time window and turn ceiling. Reminders survive intervening events and minute-scale quiet checks. Refreshed speech carries its original source. Check with `npm test`, `npm run test:court` and fresh controls in a separate `--out` directory. Use [verified cleanup](README.md#clean-up-after-a-court-experiment) after review. The [hosted errand rerun](docs/milestone-6.md#spoken-errands-with-more-time) completed six of eight greetings and both blocked deliveries. Cutting the same recordings to six turns gave zero greetings and neither blocked delivery. All nine reached the 24-turn ceiling. Both departures still produced false completion claims. Verify with `npm run court -- --replay --out test-results/court/errands-v2 --prune-private`. Test near-duplicate compression against brief cues before changing retention.

**Original study.** In four direct or disputed visible cases she retrieved the original views and reported the right colour. She declined to guess behind silk and at an empty desk. In both incidental cases she asked for details without checking the encounter. All five clear deliveries succeeded. Both unattended ones were still marked complete, and only two of eight interruptions ended with the full greeting. The 21-day storage test used sparse repeated views. Continuous weeks of distinct footage, reliable spontaneous recall and the cost of frequent decisions remain open.

[Character architecture and decision record](docs/milestone-6.md) · [Review sequence](docs/milestone-6.md#implementation-and-review)

Start with one character who can live for weeks, pursue unrelated goals and return to something she saw on the first morning. If she passed a red box while engrossed in conversation, she may later search the original view for a detail she never described. If silk hid it, she has no such evidence.

- **One turn of consciousness.** Assemble fresh context. Allow zero or more private reads and one final response with optional thoughts, notebook changes, speech, a body command and a time to reconsider. Record explicit outputs automatically. Keep internal traces out of her memories.
- **Memory and intention.** Retain private perceptions and outputs independently of request budgets. Supply rich recent experience and concise personal context. Let her search older experience and expand background or plans herself. Extend the 5B notebook with free-form notes so an unfinished thought or promise can survive unrelated work.
- **Attention and movement.** Let sensory events, her priorities and occasional quiet checks prompt thought. Keep physical activity running on a shared clock slowed during inference. Hearing speech never forces a stop. A finished walk may make a cancellation obsolete without invalidating her conclusions.
- **First check.** During a recorded walk, let her hear a voice, recall an earlier encounter and choose whether to stop. Vary when the walk ends. Repeat near contact and compare concealed cues. Preserve the original 5B and 5C speech reflex only in their baseline experiments.

**Review before milestone 7.** Compare the first sighting and the eventual request in **Box visible red**, **Box silk red** and **Box incidental red**. Check **Walk late** and **Contact timeout** in the controls, then the two **Before release** recordings in 5C and 6. Review [timing, cost and regressions](docs/milestone-6.md#results-and-limits) before advancing.

## Working on milestones 7 and 8 in parallel

**Paused.** The following study instructions and milestones 7–10 are retained for future review.

Use separate Codex sessions and Git worktrees for `codex/milestone-7` and `codex/milestone-8`. Start both from the same local `main` commit containing this plan. Use the milestone 6 implementation as the control in both studies. Each milestone can reach review independently.

**One clock.** A mind requests fresh observations and submits commands for its own body. The simulation advances time, samples each actor’s senses and resolves commands against the world at arrival. Two overlapping requests lasting the same second advance the world by one scaled second in total. A fresh look waits for that actor’s next exposure while everyone else keeps moving. Record actor, decision, tick and ordering for replay. Keep routing identifiers private to the simulator.

| Owner | Scope and files |
| --- | --- |
| 7 · Individual mind | Own [the turn interface](host/mind.py), optional body feedback, recall experiments and single-character trials. Keep alternative command timing behind explicit experiment options. Exercise early commands with a scripted clock if needed. |
| 8 · Coordination | Own [the continuous runner](src/agent/continuous.ts), [clock and session orchestration](host/character.py) and [scheduling](src/agent/scheduler.ts). Route private observations, pending requests and results per actor. Run social trials with the milestone 6 turn interface by default. |

**Shared changes.** Keep one editor per source file. Agree on the message shape and owner before changing a shared interface, including command validation, perception or replay. Put new trials and tests in separate files per milestone. Update only your milestone’s section here.

**Experiments and integration.** Run recorded controls independently with separate output directories. Stagger hosted studies across sessions to avoid distorting latency and share a single request budget. Preserve simultaneous requests *within* milestone 8 trials. Review and merge each milestone separately. Before merging the second, test the combined changes against the milestone 6 controls and both new suites. Check that overlapping decisions advance time once, private evidence stays isolated and replay reproduces command order and physical effects.

## 7. Embodiment and consciousness

How should one character sense and control her body while she thinks? Use the milestone 6 character as the baseline. Keep other actors’ behavior scripted so each comparison changes one thing at a time.

**When can she act?** Compare milestone 6’s option A (private reads, one final response) with option B (an early command ends the turn) and option C (commands during deliberation). Use the same corridor walk and spoken errand. Vary the timing of contact and the length of recall. Compare reaction distance, missed cues, repeated effects, continuity of intentions and cost. Hold body feedback fixed first, then test how richer awareness changes the result.

**When does she remember to search?** If the [unprompted recognition checks](docs/milestone-6.md#what-would-change-our-minds) expose a problem, compare automatic reminders with agent-led recall. Separate failing to initiate a search from failing to retrieve useful evidence.

Keep the milestone 6 mind interface usable with the existing senses. Compare two optional additions independently before expanding the action vocabulary.

- **Level 1, proprioception.** Try posture, hand position relative to the body, grip, velocity, reach and movement progress. Let the motor controller coordinate joints and handle contact.
- **Level 2, perceived space.** Try distance to a visible surface, depth and remembered spatial relationships with their original observation times. Test reaching and navigation with and without this information. Move a target after observation and repeat behind an occluder. Check that remembered position never becomes live tracking.

Exclude privileged queries about concealed objects, exact hidden locations, other minds or simulator identities.

**Review.** Replay the same trials with each change enabled and disabled. Compare physical outcomes, response times, privacy and cost against milestone 6. Decide separately which changes to keep. A finding that the existing interface works best is a valid outcome.

## 8. Multiple autonomous characters

How do independent minds interact when they share a world but have different evidence? Milestone 8 can use the milestone 6 interface regardless of which experiments succeed in milestone 7. Give each character a private history, notebook and attention schedule. Keep the shared world moving while their decisions overlap.

Start with two simultaneous requests using different private evidence. Repeat the two-gate and bow trials with an autonomous partner. For the bow, score visible motion, interpretation and response separately. [Mind the Motions](https://arxiv.org/abs/2511.15887) reports both missed cues and overinterpretation. Allow uncertainty when several motives fit.

**Review.** Try a handoff, a refusal and a misleading account. Let each person choose how to respond. A promise changes the participants’ expectations. Compare a third person who overhears it, one who hears a later account and one who hears neither. Replay the encounter without model calls. Trace each person’s knowledge back to their own observations or testimony. Change a cue hidden from one witness and verify that their input stays identical until an observable consequence reaches them.

**Further reading.** [Ella](https://arxiv.org/html/2506.24019) builds individual memories from sensor data. [ALIVE-World](https://arxiv.org/html/2611.20956v1) combines images with dialogue and spatial context. [ENCOUNTER](https://arxiv.org/html/2612.21536) samples gestures over time. [AgentViSS](https://arxiv.org/html/2606.15152v2) and [VS-Bench](https://arxiv.org/html/2506.02387) motivate comparing what each input reveals. [SimWorld](https://arxiv.org/html/2512.01078) and [AI2-THOR](https://ai2thor.allenai.org/ithor/documentation/objects/object-types/) illustrate reusable actions and object properties.

## 9. Demonstrate an ordinary day at court and improve visual quality

Give people independent duties, preferences and relationships, with room to explore, lose interest or change plans. Try arranging a private meeting and returning a borrowed fan with the same engine. Change the cast, object or setting through data. Remove all goals tied to a plot and verify that people still act. Use small test situations, with no extra full story production.

Give agents an ordinary goal without a suggested solution. Move a useful object or have a potential helper decline. Check whether the agent can adapt, ask for help or abandon the goal. Review blocked attempts to choose the next reusable capability to add.

Follow the [animation workflow](AGENTS.md#character-and-animation-workflow) for the next original character. Verify gestures and handoffs in first person and across the courtyard, including interrupted contact. Add the remaining cast for the pilot and the small chamber and hearing room where they meet. Reuse measured bays and modest architectural detail. Improve expressions, gestures, lighting and environment detail. Compare higher-resolution private views with the spectator view in sun and shade. Benchmark five distinct moving figures, sensor renders and a roaming camera together on the Mac.

## 10. Add one optional scenario and regression

In *The Crimson Sachet*, a senior consort has bribed a maid, the inspector has a tip and the protagonist knows only that a search is coming. The Empress wants order. Agents can choose whom to trust and how to act. A hearing can consider only what reaches it. A genuine first-life victory counts. Removing the scenario must leave a functioning palace.

On death restore the opening world. Discard stale replies and carry forward only the protagonist’s personal experiences. Compare a choice with and without a remembered clue. Target 4–6 minutes per lifetime at normal speed for this pilot alone.

End on victory or pause at a configurable lifetime or request limit. Start with three lives and 300 requests as adjustable estimates. Count retries and reserve available calls before dispatch. Save and continue mid-action and at death. Reopen twice to check for duplicate transfers, memories or calls. Victory on the final allowed action counts.

Show the stopping reason and cumulative usage. Allow raising limits on Continue. A fresh run starts without inherited memories.

Deliver a local launcher, a headless runner, a live Mac browser viewer and a free-camera replay of a saved run. Follow any person, inspect their memories and intentions and trace a changed choice across lives. Training and reinforcement learning remain outside the pilot.
