# Loose objects

A room opts in with `dynamics: true`. The same world runs in Node and in both views. Everything uses metres, kilograms, seconds and a vertical Y axis. The simulator decides contacts even when nobody is looking.

## Model

A placed object starts on a support. A hand can carry one object or keep a supported stack level. Opening the grip or applying an impulse releases the constraints. `impulse(item, J, point)` in [rigid.ts](../src/world/rigid.ts) takes a vector in N·s and an optional world contact point. It adds J divided by mass to the centre velocity and applies the torque impulse in the object's principal axes. An initially falling body can start with zero impulse. The simulator accepts boxes and circular cylinders. Their mass distribution is uniform.

[Rapier rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/) use continuous collision detection. New rooms with ground velocity make twelve 1/720 s steps per 60 Hz tick. Earlier rooms retain three substeps and the older solver settings for playback. Gravity is 9.81 m/s². [Collision shapes](https://rapier.rs/docs/user_guides/javascript/colliders/) include the tabletop, legs, apron, shelf, cases and lids, screens in their current positions, walls, the moon opening, ground, carried loads and people. The collision model uses the lesser friction coefficient and greater restitution at a contact. The defaults of 0.45 friction, 0.16 restitution and 0.02 rolling resistance are editable estimates. Geometric proxies, a small angular damping term and speed loss for rolling cylinders limit precision.

An incoming impulse can dislodge a previously placed object. Quiet bodies sleep after 20 slow supported ticks. Save data includes centre velocity, angular velocity, orientation and sleep state. The solver is rebuilt from that state each tick in stable order, so there is no extra trajectory to reconstruct on seek. A restored sleeper needs a supporting contact. A study waits for loose objects to settle for up to ten seconds after the last bodily action. A longer roll can continue from the saved state.

The event record includes the affected item, position and an estimate of net collision impulse over a substep. Local hearing gets an attenuated knock with approximate strength and direction. It gets no identifier or force value. A screen can mask the sound. The camera uses the same orientation as the solid. A hit test at an empty corner of a rotated bounding box misses.

[Near shadows](../src/art/grounding.ts) use the posed heel, toe and oriented shapes, with softer edges as the gap grows. They approximate diffuse occlusion on the paving and tabletops. Other receiving surfaces still use the main light and screen depth. Only the spectator sees the extra pass. Run `node --test tests/grounding.test.ts` and `node tests/day-light.mjs` to check the footprint against rotated objects, changing height and private views.

## Listening to movement

The optional [sound monitor](../src/day/sound.ts) uses the same distance, facing, wall and screen path as [personal hearing](../src/world/acoustics.ts). It includes the listener’s own steps. There is no transmission below the simulation’s threshold. Turning the spectator camera leaves the path unchanged. Seeking or switching ears clears pending sounds. During playback the world steps through each contact, even when the next pose is a saved checkpoint.

For headphones, the monitor approximates the propagation delay at 343 m/s, offsets the farther ear, filters obstructed paths and compresses levels. Short friction bursts and decaying resonances approximate [sound from physical contact](https://graphics.berkeley.edu/papers/Obrien-SSR-2002-07/Obrien-SSR-2002-07.pdf). Step speed affects the secondary contact. Object mass and impulse affect brightness and drive. This is a small procedural approximation. There is no measured material response, room acoustic solution or synthesized speech. Agents still receive coarse private evidence. No model consumes these audio samples.

## Body size in a shared room

A station can set `bodyScale` from 0.9 to 1.1. The default is 1. [Body dimensions](../src/core/body.ts) multiply a single adult rig, including its soles, the hand and foot sweep, the head and torso, seated clearance and the optical viewpoint. Neutral eyes are at 1.596 m on the original. Hair and ornaments extend higher. Physical contacts and supports stay in world metres. The rig converts them back into skeleton coordinates for posing, so the same bench and tray keep their dimensions and mass. Reach and hand span scale unless the station specifies them. Strength, skill, walking speed target and the conservative travel corridor stay independent of size.

[Relative stride measurements](https://pubmed.ncbi.nlm.nih.gov/19268378/) motivate varying foot spacing and cadence. Real changes in limb proportions [also affect economy and preferred speed](https://pubmed.ncbi.nlm.nih.gov/21653821/). The linear stride law and bounded range here are simulation choices. This is uniform adult scaling, with the same proportions, effective striking masses and motor control. It does not simulate growth, strength differences or individual joint limits.

Run `node --test tests/size.test.ts`. Over 8 m the five test bodies took 22, 21, 20, 19 and 18 steps at 90, 95, 100, 105 and 110 percent. A supporting ankle stayed within 0.001 mm of its prior position and the head collider tracked its rig reference within 7 mm. The checks also resume a seat transfer, compare a loaded board to its grip and move a stone with a hand or a foot at each size.

Set this per resident under **Setup → Starting place, size and robe**. Only the resident gets their own neutral eye, reach and hand dimensions. In the six offscreen runs in `.venv/bin/python -B -m tests.stature_replay` a 1.60 m divider reveals the speaker’s robe to a person with eyes near 1.76 m. A recorded controller bows only when a green sample is visible. With eyes near 1.44 m the same two colours give identical complete inputs at ticks 0, 180 and 360. The words arrive at tick 34 in each trial. With a taller screen, both the size and the colour of a silent hidden person can change without affecting those inputs.

## Starting, turning and stopping on foot

New days use `momentum: true`. A [ground velocity](../src/core/walking.ts) in metres per second survives a seek or change of control. Each step limits the change in velocity, approaches the requested direction and checks for contact. Tight bends reduce the approach speed. The brake looks ahead along the path and inverts the discrete sum of the remaining decelerating steps. Short trips can finish without reaching cruising speed. The same calculation applies to a deliberate walk, a follower, a keyboard step and a walk to sit down.

[Measurements of speed over different distances](https://elifesciences.org/articles/81939) and [observations of curved paths](https://pmc.ncbi.nlm.nih.gov/articles/PMC8307777/) motivate these behaviours. The parameters are estimates for this model. A relaxed walker targets 1.06 m/s. Someone catching up can reach 1.43 m/s. The limits on acceleration, planned braking, changing direction and an abrupt halt are 1.65, 2.1, 2.75 and 3.45 m/s². Hard contact can stop travel in a single tick. A body already walking waits until it has stopped before starting stationary work. There is no simulated loss of balance. A new local continuation from an old recording estimates velocity from current gait and facing when necessary. Playing the archive itself retains its original acceleration rules.

Run `node --test tests/walking.test.ts tests/steering.test.ts`. Trips of 0.13 m, 0.45 m and 4 m from rest reached 0.48, 0.91 and 1.06 m/s. Cancelling at normal speed took another 0.154 m, close to 0.163 m from the continuous braking formula. The other checks cover approaching a right angle, coasting toward a barrier, coincident steering and gaze, saving in the middle of a stop and handing back control. In `node tests/day-footing.mjs 300` and the same command with `--qing`, 180,000 poses had less than 0.001 mm of measured support shoe drift, at least 11.7 mm between soles and at least 7.0 mm of hem clearance in the mesh samples.

New turns store an angular velocity. The [braking calculation](../src/core/walking.ts) also applies in radians. A free turn allows 4.05 rad/s and 27 rad/s². With a support kept level, these become 1.48 rad/s and 3.5 rad/s². Stopping halfway through a turn takes a little more space and time. These are motor parameters for this scene. Run `node --test tests/walking.test.ts` for 30–120 Hz calculations, a reversal, wrapping past π, interruption and save restoration. Existing recordings retain the original turn timing. Taking over an older session starts angular velocity at zero.

### Moving without turning

Hold **Shift** as you start a movement with **W A S D** or choose one step from **Move**. A tap asks for 36 cm. [The same ground calculation](../src/core/walking.ts) drives travel in any direction, with separate limits on body yaw. A held key renews a straight request. The direct movement stops at a barrier without looking for a path around it. After an interruption the original destination and heading can be resumed. A relative step inside a sequence uses the body’s heading at the start of that step.

In [experiments on sideways walking](https://pmc.ncbi.nlm.nih.gov/articles/PMC3917343/) participants chose roughly 0.58 m/s and expended over three times as much energy per metre as when walking forward. [Comparisons of forward and backward walking](https://pmc.ncbi.nlm.nih.gov/articles/PMC10223441/) also report shorter steps when backing up. The simulator interpolates speed, stride length and effort between directions. Effort is a dimensionless estimate. Over 1.5 m from rest the peak speeds were 1.06 m/s forward, 0.76 backward and 0.57 sideways. The step to the side opens with the leading foot and closes with the trailing foot. Arm swing follows the forward component. Each half of the hem follows the ankle on that side. The legs are driven, with no model of crossing steps or slipping on the floor.

Run `node --test tests/direction.test.ts tests/steering.test.ts tests/stability.test.ts` for direction changes, interruptions, contact, controls and a carried load. Braking displaced the top piece at friction 0.18 and kept it in place at 0.45. Run `node tests/day-footing.mjs 20 --steps` to check the imported character. Across 4,800 poses, support shoe drift stayed below 0.001 mm, sole separation exceeded 11 mm and hem clearance exceeded 17 mm. `node tests/day-guide.mjs` includes passing through a screen, stepping back with the keyboard and returning with the menu.

The [decision contract](../host/steps.py) uses the same body-relative distances for a walk or a step. A step can cover up to 1.5 m. Run `.venv/bin/python -B -m tests.steps_replay`. The listener first sees a screen. Moving 94 cm sideways and then 18 cm back reveals a speaker if the screen is narrow. Only one robe colour triggers the recorded control’s next movement. Widening the screen keeps the two variants identical through all four openings, including images, sounds, action targets and timing. These trials use recorded responses. They test the view and motion available to an agent.

### Weight shift and cloth movement

New days use `inertia: true` with linear and angular velocity. The [body response](../src/world/inertia.ts) uses the change in **actual** velocity. It leans into a moving curve and back while braking. A stationary pivot alone gives no such lean. [Curved walking measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC4325939/) found inward trunk inclination that varied with gait speed. Here the feet and hips share the work. The trunk approaches a fraction of the angle of the effective gravity vector. The gains, damping and limits are engineering estimates.

The lower garment lags travel and rotation independently. [Damped oscillators](../src/core/oscillator.ts) advance at the body clock, including after the feet stop. Each save stores displacements and rates. The skirt bones use the resulting swing and torsion on top of the leg motion, with reduced freedom while sitting or bending. The fabric remains a skinned surface without self-collision or air flow.

The [leg solution](../src/world/footing.ts) moves and lowers the pelvis to keep both ankle targets reachable. The skeleton uses its actual bone lengths. Physical hearing and pressure use the same stride and support calculation with measurements from the neutral rig. This still omits some contributions from head gestures and breathing.

Run `node --test tests/inertia.test.ts`. The checks cover constant drive, critical damping, both turn directions, two speeds, braking, a stationary pivot and resuming from a checkpoint. Over 2,640 poses on six paths, the largest distance from the simulated head centre to the corresponding point on the imported rig fell from 37.1 mm to 6.6 mm. Check shoe and hem clearance with `node tests/day-footing.mjs 300` and again with `--qing`.

## Moving contacts

The [moving surfaces](../src/world/surfaces.ts) include sliding screens, hinged lids, gripped or guided items, and each person's head, trunk, upper and lower legs and shoes. Prescribed motion gives a contacting object the relative velocity of the surface. A seated torso moves over the seat as the knees bend. A descending foot yields to low solid objects and can also send one sliding. The collision and rendering code use the same lifted ankle. A [touch](../src/world/kinematics.ts) delivers a coarse site and strength only to the person in contact. It carries no identity or motive. Someone nearby may hear a knock.

Run `node --test tests/surfaces.test.ts`. A 0.1 kg box or cylinder approaches at 4.5 m/s. The walker approaches, stands still or recedes at 1.06 m/s. Across 19 starting distances per direction and shape, the average absolute difference from the normal rebound calculation was under 0.08 m/s for each shape. A partition and a near miss both prevented touch. Other tests include stepping onto a low object, striking one with the side of a shoe and restoring partway through a step.

### Slipping and tipping

With `loadDynamics` a moving support can lose static contact. For each layer [the calculation](../src/world/stability.ts) combines the masses and centres of the pieces it is carrying. It checks that the required tangential acceleration is within the friction limit and that the centre of pressure falls inside the base of the box or cylinder. The effective downward acceleration in the moving frame is 9.81 plus the upward acceleration of the support, in m/s². See [slipping and tipping](https://engineeringstatics.org/Chapter_09-slipping-vs--tipping.html) for the two equilibrium checks.

When a condition fails, the released pieces enter the rigid-body solver at their previous positions and velocity. They can slide, fall, roll or settle in a different position. A sleeping upright piece fully supported on a suitable surface can participate in a later lift. The static estimate assumes a level bottom and uses the same coefficient for static and sliding friction. The base stays level. Touch approximates pressure at the grip. There is no force feedback through articulated fingers.

Run `node --test tests/stability.test.ts` and `node tests/day-stability.mjs`. The material change from 0.45 to 0.30 produced an 8 mm shift. At 0.18 the load fell. The walk, lift, placement and both room views used the same commands. With the original friction and two upright cylinders 62 mm across and 210 g each, the 80 mm cylinder stayed upright. The 200 mm one toppled. A check of 4,600 object poses compares the two renderers to physical centres. Use the [camera list](../scripts/load-shots.json) to compare both heights and listen to the tall one.

```sh
node tests/day-stability.mjs test-results/day/supports
npm run day:record -- test-results/day/supports/short scripts/load-shots.json Short
npm run day:record -- test-results/day/supports/tall scripts/load-shots.json Tall --sound
cd test-results/day
ffmpeg -i Short.mp4 -i Tall.mp4 -filter_complex '[0:v]crop=958:1080:480:0[left];[1:v]crop=958:1080:480:0[right];[left]pad=962:1080:0:0:color=0x321b0e[l];[l][right]hstack=inputs=2[v]' -map '[v]' -map 1:a -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -c:a copy -movflags +faststart Balance.mp4
```

### External impacts on a load

New days and local continuations use `loadDynamics: "impacts"`. The older boolean mode preserves the initial static calculation. An actual contact can disturb a carried piece. In the [first pass](../src/world/rigid.ts), the solver tests for a force on a piece resting on the gripped base. Above the small impulse threshold it discards the tentative result, [releases the piece and everything resting on it](../src/world/stability.ts), and calculates the tick again with their original positions, velocities and finite masses. Repetition is bounded by the number of attached pieces. Only the accepted pass produces pressure and impact events. Siblings remain supported until they too are disturbed. A hand or foot strike uses the same support links and a single impulse at the first contact point.

The threshold in N·s is the greater of 0.0001 or mass in kg times 0.025 m/s. It filters steady reactions and numerical noise. The exact transition between sticking and sliding may differ for a compliant real surface or a gentle, sustained push. A large transient can cause a slip and renewed support even if the piece hardly moves. The hand can feel a blow at the gripped base but it cannot lose grip from impact. A person who hears the knock gets no identifier.

Run `node --test tests/loaded-impact.test.ts`. In 36 centred impacts on frictionless material, a 115 g body at 4 m/s hit a supported 210 g box or cylinder. Horizontal momentum error was below 0.0001 kg·m/s on each axis. The ratio of separation to closing speed stayed within 0.03 of 0.16. The checks include off-centre blows, an item resting on another, a near miss, a moving base, a tap during an offer and a restore in flight.

Run `.venv/bin/python -B -m tests.loaded_replay` to hold the speech and movement fixed and change the colour of a carried piece. The second resident’s complete inputs differ in the open and match behind a screen. The incoming piece lands on the support in the open trial. With a screen it hits the screen. The carrier hears a knock in both conditions and feels pressure on the hand only in the open one. The controls are recorded. The outcome comes from the solver.

`node tests/day-stability.mjs test-results/day/loaded` compares physical centres with 6,884 poses in the two renderers, including the five earlier trials, a tap and two tosses. To film the toss with the carrier’s sound, run `npm run day:record -- test-results/day/loaded/toss scripts/impact-shots.json Impact --sound`. The example starts with a rectangular load. The incoming object displaces it at tick 216 and finds fresh support at tick 243. Replacing the load with a cylinder gives a different trajectory.

## Protective movement

A room can set `avoidance: true`. A brief [protective movement](../src/world/brace.ts) can follow a visual warning or strong head or trunk pressure. Pressure alone gives no direction. In a free stance the upper body leans and the head turns. During a constrained manipulation the response is limited to the face and head. The physics proxy, eye socket, ears and skeleton move together, and actions continue. A warning never cancels an incoming collision.

Run `node --test tests/protection.test.ts` for delay, refusal to stack simultaneous responses, recovery, checkpoint validation and a comparison against the GLB. For 390 standing poses across four headings and both directions, the collision centre stayed within 12 mm of the reference point in the animated head. The approximation is less precise during a walk, bend or head gesture.

## Driving a movement

A release opens either hand. Power zero drops the load. A greater input drives the hand forward and upwards before the fingers open. The mass relative to lifting capacity and accumulated arm effort reduce the excursion. Each piece of a stack leaves the actual grip with the preceding velocity and can then move independently.

A strike aims at a remembered spatial point. Both a hand and a foot use the [same timed movement](../src/core/motor.ts), [swept contact and impulse law](../src/world/rigid.ts). [The limb profile](../src/world/stroke.ts) supplies a reachable region, pad size, timing and effective contact mass. Stance and fatigue constrain the movement. The first physical surface wins, including an intervening screen or the desk under a moved object. The initial relative velocity includes any spin at the hit point. Normal impulse accounts for the torque arm and restitution. A separating contact adds no energy. Each actuator commits once and withdraws. An interruption preserves any momentum already transferred. The approximation models a brief normal contact, without sustained rubbing or a reaction that can unbalance the striker.

## Reproduce

Run `node --test tests/rigid.test.ts` for falling, sliding, sideways impacts, changes of support, rotation, audible evidence, clearance and checkpoint tests. A one-metre fall crosses the ground within one tick of the analytical prediction. With 1 m/s starting speed on a level floor and friction coefficients 0.1, 0.3, 0.6 and 0.9, the stopping distances are within 9 mm of the sliding-friction calculation. Run `node tests/day-dynamics.mjs` to compare three objects, including an impact with a walker, over 241 ticks in Node and Chromium, check both camera transforms and restore a view taken before impact.

Run `node --test tests/stroke.test.ts` for grip timing, whole-stack release, heavier loads, cancellation, a moved target, obstruction and strikes from all four limbs. `node tests/day-stroke.mjs` poses the exported skin at 1,908 ticks including 12 contacts and six releases. It checks planted feet, fingertip and ankle positions, the shoe surface, garment clearance and motion continuity.

## Limits

People walk under motor control. The body uses spheres and capsules. Driven surfaces do not recoil. The lower legs follow the ankle targets, without all of the rig's weight shifts. Low supports use conservative footprints. Small transient overlaps and contacts at an empty corner are possible. A moving hand has a contact pad during a strike. Free-moving sleeves and fingers have no general collision shape. The route planner reserves additional room for robes. Garden beds and architecture have simplified shapes. Sleeves, hair and skirts use animation controls. Rigidity means a sheet keeps its shape and lacks aerodynamic flutter. Precise placements, lifting and supported sliding remain controlled actions with geometric, grip and load limits. There is no cloth solver, breakage, liquid, injury or general articulated balance simulation. Numerical results are for this solver version and timestep.

## Perception and action

New situated runs expose both movements through a [strict schema](../host/impulses.py). A strike needs a leased frame and a point on that picture. A release needs the actor's own side and effort. Either can join a short sequence. An empty hand can confirm that the load is gone. It cannot establish a landing or another person's receipt.

Run `.venv/bin/python -B -m tests.impulses_replay` for an offline two-person comparison in another room. The moving actor uses one recorded foot aim, releases a board and says “Here.” The other side gets only private evidence. The green and violet conditions produce the same impacts and words. The observer's pictures and test response differ in view. Behind an opaque, acoustically transparent screen all three of the observer's complete model inputs match, including timing and action targets. Recorded replies test the interface and physics only.

## Watch the control check

Run the following local commands from the repository root. No subscription or model call is involved. The 10-second film uses an operator test through the real first-person camera with four residents on their own routines. The interactive copy keeps the full physical timeline. Guide the attendant before release to try a different movement.

```sh
npm run day:build
node tests/day-drop.mjs
node tests/day-physics.mjs test-results/day/physicalCurrent
node scripts/offline.mjs --day test-results/day/physicalCurrent/day.json test-results/day/MotionSound.html
node tests/day-sound.mjs test-results/day/MotionSound.html
npm run day:record -- test-results/day/physicalCurrent scripts/physics-motion-shots.json MotionSound --sound
```
