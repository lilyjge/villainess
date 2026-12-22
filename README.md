# A living palace

[World plan and perception tests](PLAN.md) · [Two-gate illustration](docs/two-gates.html) · [Project and animation workflow](AGENTS.md)

The goal is a palace where autonomous characters go about their day, pursue their own goals and sometimes get caught up in intrigue. *The Crimson Sachet* is the first planned scenario. The gallery below is the current art and motion study. The two-gate illustration shows the proposed agent view without running a model.

## The Crimson Sachet · gallery study

[Open the standalone gallery](output/protagonist/The-Crimson-Sachet.html) · [Watch the 28-second film](output/protagonist/Through-the-Moon-Gate.mp4) · [Inspect the portrait](output/protagonist/Portrait.png) · [See the reference sheets](references/README.md)

![The young consort beside the plum screen in the interactive browser gallery](output/protagonist/Gallery.png)

This first character study brings the young consort into one covered gallery and courtyard. **Watch scene** follows her through the moon gate, catches a glance toward the screen and shows her lifting the red sachet off its peg. The route, listening gesture and pickup use saved commands for a repeatable art review. She can also walk and interact under direct control.

Double-click the [standalone HTML](output/protagonist/The-Crimson-Sachet.html) to run the gallery locally in a WebGL 2 browser. Its code, character and surface artwork are embedded. It works offline and makes no inference calls. The film is a silent recording of the same 3D scene at 1920 × 1080 and 30 fps.

## Explore

| Control | Result |
| --- | --- |
| Watch scene or R | Restart at the moon gate, or stop the current rehearsal. This resets the sachet and selects one performer. |
| 1, 2, 3 | Select portrait, full figure or gallery. A preset reattaches the camera. |
| Drag, scroll or pinch | Orbit and zoom. Taking over the camera leaves the rehearsal running. |
| Shift-drag or right-drag | Adjust the framing. In Gallery view, move freely across the court while the consort goes about her action. Two-finger panning also works in wide views. |
| Click the paving, use WASD or arrow keys | Take control and walk. Clicks plan a path around furniture and walls. Keyboard movement follows the camera heading. |
| Click the stand or use the sachet button | Approach, take the cord or return it. A gesture interrupted before contact leaves the pouch where it was. |
| Rest, Walk, Listen, Bow | Choose a gesture or start a continuous walk between the gallery and the gate. |
| Space, O, H | Pause the world, orbit automatically or hide the interface. Escape restores the interface or stops an action. |
| People menu | Choose one, five or ten moving copies. Enable the frame-rate display here. |

The extra performers are a rendering test. They share geometry and materials, with separate skeletons, expressions and action clocks. They do not perceive, negotiate with or physically block one another. The multi-agent story, private memories, regressions and hosted decisions belong to the later simulation.

## Character handoff

| File | Purpose |
| --- | --- |
| [consort.blend](character/consort.blend) | Editable Blender 5.2.5 master with packed maps, rig, custom expression and grip controls, lights and camera |
| [Character guide](character/README.md) | Rebuild instructions, control names, study selections and fit limitations |
| [Turnaround](character/views/Turnaround.jpg) and [portrait](character/views/Portrait.jpg) | Studio views of the model from Blender |
| [consort.glb](public/models/consort.glb) | Neutral skin for live posing. One 51-joint skeleton, nine mesh primitives, 85,632 triangles and three embedded maps |
| [Consort-animated.glb](output/protagonist/Consort-animated.glb) | Portable version with eight reusable, in-place clips. All clips were opened again in Blender and sampled in Three.js. |
| [Frame timing](output/protagonist/performance.json) | Local Chromium results, GPU completion checks, resolution, draw calls and triangles |

The character faces +Z, with +Y up and +X to her left. Units are metres. Her updo reaches 1.809 m. The browser uses the neutral skin and computes the hands, feet, face, cuffs and skirt from the current world state. Her layered fabric has fitted weights. Deep squats and overhead reaches may require further garment work.

| Portable clip | Seconds | Use |
| --- | ---: | --- |
| Idle | 6.60 | Loop with breathing, eye movement and a light hand clasp |
| Walk | 0.789 | Loop with 0.836 m of travel per cycle at 1.06 m/s |
| Listen | 2.85 | Eye movement leads the turn of the head |
| Bow | 3.00 | Formal greeting with a lowered gaze |
| Take | 2.25 | Close fingers, lift the loop over the peg and draw it toward the body |
| Carry | 6.60 | Stationary loop with the right hand raised |
| WalkCarrying | 0.789 | Walk with the right hand holding the cord |
| Return | 2.25 | Place the loop on the peg and release |

The portable file contains the consort. The sachet is a separate world object. In either exchange, switch its anchor between the hook and the **Grip_R** marker at 1.215 seconds, 54% of the way through the gesture. At the stand the consort faces π radians at (1.356, 1.035) on the XZ plane. The hook is at (1.600, 1.137, 0.555) in XYZ. The browser simulates the suspended pouch and tassel.

## Character control

The browser exposes `window.court`. A controller can read `perceive()` and submit `act(command)`. The observer has separate `observe()`, `camera()`, `stats()` and `frame('gallery')` methods. Keep observer state out of a future agent prompt. The character observation uses her position, facing, range, the screen, columns, walls and gate opening. It is a lightweight sight test for four landmarks. Foliage, other performers and full mesh-level occlusion are outside this study.

This example looks toward the stand and acts on a visible object from the starting position.

```js
const court = window.court
court.pause()
court.act({ action: 'face', yaw: 1.95 })
court.advance(1)
if (court.perceive().visible.some(item => item.id === 'sachet')) {
  court.act({ action: 'take' })
}
court.resume()
```

Other commands include `{ action: 'walk', x: 1.68, z: -12.35 }`, `listen`, `bow`, `idle`, `return` and `stroll`. Each request returns whether it was accepted. The stage runs at 60 fixed simulation steps per second. While paused, `advance(seconds)` runs up to 60 seconds in one call. `rehearse(false)` starts the saved actions with the camera under manual control.

- [Layout and navigation](src/core/plan.ts) share measurements with the 3D gallery. The screen, stand, planting beds and moon gate participate in path planning.
- [Actor state](src/core/actor.ts), [character senses](src/core/senses.ts) and [review commands](src/core/rehearsal.ts) run without WebGL or a browser. The [camera track](src/shots.ts) reads the state without changing it.
- [Rig](src/motion/rig.ts) and [motion](src/motion/animate.ts) handle two-link inverse kinematics, expression weights, walk cycles and pose transitions. The [bake script](scripts/animate.mjs) records these poses into the portable GLB.
- [Gallery](src/art/gallery.ts) repeats a 2.75 m bay with instanced architecture. The painted screen and pouch panels sample artwork from the approved reference sheets. All surrounding geometry is built in 3D. Camera cutaways affect rendering alone.

## Local development and verification

The working setup uses Node 24.20, npm, Vite, TypeScript and Three.js. The lockfile pins the dependencies. On a fresh checkout, run `npm ci`. Playwright's full Chromium browser is needed for the browser checks. The film recorder also uses FFmpeg.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve the project on the loopback address |
| `npm test` | Run the headless navigation, perception, possession and deformation tests |
| `npm run bundle` | Type-check, build the viewer, validate the eight clips and write the offline HTML |
| `npm run test:browser -- --production` | Exercise the built viewer, touch-sized layouts, manual intervention and camera independence |
| `npm run test:browser -- --offline` | Run the same checks on the standalone file with networking disabled |
| `npm run benchmark` | Sample one, five and ten figures and the five-figure follow view. Writes to `test-results/performance.json`. |
| `npm run record` | Recreate the two browser stills and the film from the offline build |

The single-figure close views use depth of field when supported. Wide and multi-figure views skip it. Only the lead casts a full dynamic figure shadow. The other copies have contact shadows. The browser caps the drawing buffer near 2.43 million pixels and stops redrawing a settled, paused camera. Performance results describe this gallery on one Mac. A larger palace, unique wardrobes, separate model textures and agent inference will have different costs.
