# Can the world push back?

**Recommendation for review.** Try the next articulated prototype in the single-threaded MuJoCo WebAssembly package. Keep Rapier in the gallery and keep both benchmarks. Both hinges stalled, recovered, recoiled and replayed. MuJoCo had lower measured step cost here, a compact joint state and much less lateral drift on the elastic drop. We have yet to test a whole person, moving furniture or the full palace in MuJoCo. This experiment makes no production engine change.

## Run it on the Mac

With Node 24, `npm ci` and the project's Playwright Chromium installed, run from the repository root.

```sh
npm test
npm run physics
node tests/bench.mjs
node scripts/bench-film.mjs
```

Only the last command needs FFmpeg with H.264 support. It produces a silent, captioned 32-second comparison at half speed. Everything goes under the ignored `test-results/bench/` directory.

- Double-click [review.html](../test-results/bench/review.html). Both engines run in the page without a server. Select **Heavy** and watch the prescribed arm. Try **Remove barrier** with **Joint** selected. Then try **Recoil** with **Reaction**. Scrub or click the plots. The red line marks cancellation or removal. **Tick mean** averages contact force over each completed 60 Hz tick. The readout above it and **Save traces** retain raw samples.
- **Compare measurements** gives the two-second outcomes. **Try a different load** reruns the push with another mass, friction coefficient, offset or carriage. Each change starts from rest. The controls edit a fixture, never a solved pose.
- [results.json](../test-results/bench/results.json) records settings, input schedules, versions, hardware, costs and all 78 results. Adjacent JSON traces retain every substep. XML files contain the MuJoCo models. The [runner](../src/bench/run.ts) supplies the initial pendulum velocity, control and barrier switch. Loading XML alone will not drive the arm. [comparison.mp4](../test-results/bench/comparison.mp4) shows eight trials.
- The [offline check](../tests/bench.mjs) compares all summary fields to the headless run (absolute numeric tolerance 0.000001), changes the camera and load, checks playback, exports CSV and checks a phone viewport. The [solver tests](../tests/bench.test.ts) exercise exact restore before and during contact, at cancellation and after barrier removal. The original [palace control](../tests/palace.test.ts) remains separate.

## What moved

These are local runs on an Apple M4, Node 24.20.0, Rapier 0.12.0 and MuJoCo 4.2.0. Each pair gives **Rapier / MuJoCo** at 720 Hz. Travel and yaw are measured at 2 s. Impulse is the signed X component delivered to the load. Motor work is net mechanical work.

| Trial | Travel X (mm) | Yaw (rad) | Impulse (N s) | Time at torque cap (s) | Work (J) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Centre | 124.3 / 125.0 | −0.102 / −0.099 | 1.400 / 1.396 | .242 / .242 | .414 / .413 |
| Offset by 65 mm | 81.8 / 79.3 | −0.533 / −0.502 | .877 / .876 | .126 / .125 | .309 / .302 |
| Heavy, 8 kg | .13 / .14 | ≈0 / ≈0 | 3.615 / 3.615 | .632 / .632 | .042 / .040 |
| Rough, μ = .85 | 2.1 / 2.2 | ≈0 / ≈0 | 3.596 / 3.596 | .629 / .629 | .051 / .051 |
| Sliding carriage | 47.5 / 48.1 | −0.037 / −0.033 | .825 / .820 | .089 / .090 | .253 / .250 |

- **Resistance.** Both centre pushes first contacted at .349 s and crossed 2 mm at .364 s. The rough block barely crossed at .376 s. The heavy one never did. At first contact the available sustained normal force is about 5.25 N. Compare μmg of 3.06, 10.01 and 20.40 N for the light, rough and heavy cases. Initial impact can still move a load. The centre mark aligns at first touch only. The pad then follows an arc.
- **Reaction.** Fixed support impulse on the arm was +1.399 / +1.395 N s for the centre push. On the frictionless X rail the 3 kg carriage ended 308.5 / 306.5 mm back and was still free to coast. The peak momentum residual stayed below .001 N s. The rail has no end stops.
- **Barrier.** Both motors saturated against the stop. Peak intrusion was .4 / .6 mm. The stall force times its perpendicular lever agreed with 2.4 N m within .02 N m. Removing the barrier at tick 36 let the hinge reach .356 rad before returning near zero. Removal is an external fixture change.
- **Cancellation.** Cut power at ticks 10, 23 or 66. Early release still allowed a gentle brush around 1.025 s. During contact the block moved another 6.6 mm, receiving .065 / .066 N s after motor torque went to zero. Late cancellation left the full translation intact. The unpowered beam can coast past its rest pose. Every restored trace matched the uninterrupted serialized samples at both rates, including accumulated work and impulse.
- **Failed control.** The existing [prescribed surface update](../src/world/kinematics.ts) moved both the 1.2 and 8 kg blocks 121.4 mm. It advanced 120.6 mm past the stop's near face. A kinematic pad and fixed barrier cannot displace one another, so no resolved force is reported for that pair. Driven cancellation freezes the target. There is no driven pendulum, floating support, measured motor work or second drop solver. This isolates the gallery's surface rule without its rig, navigation or scripted strikes.

## Calibration and sensitivity

The [fixture](../src/bench/fixture.ts) defines the bands. Expected failures stay in the results even when the regression suite passes. At both rates, dynamic push outcomes were compared to the 720 Hz Rapier reference within 25 mm planar displacement and base travel, .08 rad yaw and .35 N s pad impulse. These broad outcome bands say little about peak force. Doubling the rate changed centre travel by less than .3 mm per engine, but changed raw peak force from 105 to 197 N in Rapier and 79 to 71 N in MuJoCo. Use impulse or a fixed averaging window for comparisons.

- A uniform beam with centre distance L/2 and hinge inertia I has small-angle period 2π√(I/(mgL/2)). The expected 1.1118 s and measured 1.1111 s at 720 Hz agree within 2%. The passive fixture starts at the bottom with .35 rad/s around +X. It uses the same beam mass and section, without the pad.
- Drop timing is the first solved interval ending above .1 N. The expected √(2h/g) for 180 and 500 mm is .192 and .319 s. Both engines gave .193 and .321 s within three steps. Rest error means centre height relative to an upright block on the desk. Penetration uses the lowest rotated corner. Drift is the greatest horizontal centre displacement since release.

| Drop at 720 Hz | Rebound (mm) | Peak penetration (mm) | Rest error (mm) | Drift (mm) |
| --- | ---: | ---: | ---: | ---: |
| 180 mm | .3 / .7 | 1.5 / 2.1 | <.1 / <.1 | .1 / <.1 |
| 500 mm | 1.6 / 4.2 | 2.7 / 3.7 | <.1 / <.1 | .2 / <.1 |
| 500 mm elastic | 173 / 134 | 2.7 / 6.2 | <.1 / <.1 | **247** / <.1 |

The rebound target is e²h, about 151 mm for e = .55. Bands are 45 mm rebound error, 12 mm penetration, 2 mm rest height error and 1 mm drift. **The Rapier elastic block tumbled.** At 1440 Hz it drifted 131 mm and rested on another face, 40 mm higher. Switching just Rapier to standard PGS reduced drift to 13 and 32 mm respectively, still outside the band. This result concerns this contact configuration and version. MuJoCo's soft contact gave more penetration. An exploratory stiff setting (time constant .004 s, damping ratio .19) even gained energy at 720 Hz. The retained elastic setting uses .012 s and .24. The material match is approximate because the solvers use different restitution laws.

## Implementation and limits

- The measured floor spans 4 × 3 m. A 2 × .82 × .08 m desk slab ends at Y = .76 m. The .14 × .12 × .20 m block defaults to 1.2 kg and μ = .26. +Y is up, +Z is forward and the zero-angle beam points along +Z at .82 m. The uniform 1.2 kg beam is .46 m long and .036 m square. Only its massless 40 mm radius spherical tip contacts the load. The post, rail artwork, desk legs and markings have no collision geometry. The headless model has no inhabitants or sensors.
- One unrestricted hinge about +Y connects the base and beam. Positive rotation sweeps toward +X. The optional passive carriage translates along X without rotation. A smooth target rises from 0 to .38 rad over ticks 6–36, holds until 42 and returns by 72. The motor expires at 84. At each substep clamp 52 times angle error minus 3.8 times angular speed to ±2.4 N m. Cancellation disables the drive without replacing momentum. No assistant controller holds the arm up or arrests it. The bench has no anatomical limits, art rig mapping, finger grip, standing balance or operator policy.
- [Rapier](../src/bench/rapier.ts) uses an impulse joint, body torque and frictionless tip, one solver iteration with 16 internal PGS iterations, .04 mm allowed error and .2 mm prediction. [MuJoCo](../src/bench/mujoco.ts) uses its hinge motor, Euler integration, an elliptic friction cone and normal-only pad contact. Default soft contact uses .004 s and damping ratio 1. The same desk and block friction is assigned on both sides. One 60 Hz clock uses 12 or 24 substeps. The viewer seeks solved rows and never steps physics on a draw.
- Forces come from Rapier contact events or MuJoCo contact-frame projection. Reaction on the arm is opposite the reported pad force. Support X force is the change in arm plus carriage X momentum per second plus pad force. This measures the net support reaction indirectly. Drops instead report vertical force from momentum change with gravity removed. Work sums torque times angle change. Zeros in inapplicable raw fields are placeholders. Quaternions use XYZW. Restores use Rapier world snapshots or MuJoCo integration state including warm start, with the controller clock, trial and accumulators. Only same-version, same-code local saves were tested.
- **Cost per simulated second.** Median of seven two-second heavy trials after two warmups, excluding setup, rendering and file output but including control and sampling. At 720 / 1440 Hz, Rapier took 8.0 / 15.6 ms, MuJoCo 5.2 / 10.3 ms and Driven 6.2 / 12.5 ms. Both solvers ran inside the offline Chromium file. The existing palace benchmark measured 85.5, 69.9 and 42.2 fps with one, five and ten driven figures at 1080p. Those figures never used the experimental hinge.
- **Mac path.** The [standalone build](../scripts/bench.mjs) embeds the official single-threaded MuJoCo WASM, Rapier and Three.js. A future viewer can consume the same tick samples and keep the gallery entry separate. A native backend would require a separately installed process or packaged app and local communication for live control. A double-clicked HTML file could still replay recorded poses by itself. Nothing here requires a native install or a hosted decision model.

## Regression checks

All 230 Node tests passed, including 13 bench tests. All 78 offline summary comparisons passed. These checks preserve the physical failures above. The gallery build, both offline entry points, apple-room occlusion, two-gate perception checks and driven-figure benchmark also ran on the Mac. Repeat the gallery checks separately.

```sh
npm run bundle
npm run test:browser -- --offline --simulation
npm run test:browser -- --offline
node tests/room.mjs
npm run test:perception
npm run benchmark -- --simulation
```
