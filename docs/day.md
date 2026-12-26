# A day at court

On this Mac, double-click **Court.command** in the checkout. From a terminal the equivalent is `npm run day:launch`. Wait for the browser and keep the terminal open while recording. The launcher binds a random port on 127.0.0.1 and opens a session-specific URL. A fresh checkout needs [Node and Playwright](../README.md#local-development-and-verification) and the [host environment](../README.md#rehearse-without-a-subscription). On an existing checkout, update the Python packages in `host/requirements.txt` to include the local image comparison dependencies. The viewer alone needs Node for the build and a WebGL 2 browser to play.

## Three ways to watch

**Inspect** shows the [decision source](cognition.md#who-chooses-an-action) under a person’s view. Expand it for details. An inactive goal is free text kept for a future model run. Replaying a recording never invokes its original decision maker.

| Mode | What happens | Subscription |
| --- | --- | --- |
| Routines or **Preview movement** | The browser follows local routes. The opening gallery cast also uses a few prepared lines and a delivery. Restart repeats the same walk. | None |
| **Record rehearsal** | A small controller walks to familiar places and looks toward voices. This exercises the actual offscreen sensors, concurrent clock, private histories, notebooks and playback. | None |
| **Start with subscription** | Each resident independently interprets personal goals and evidence, chooses movements and may speak. A model request can take several seconds. The world continues during that time. | Uses the Pi-based client in [model.py](../host/model.py). |

Choose **Setup → 清宫 · Qing court**. The editable [five roles](../src/day/qing.json) have ordinary preferences and a few familiar voices. They have no named counterparts, plot or outcome. Edit each background and goal separately. Under **Familiar voices and places** you can give someone a favorite among their known destinations. They may still go elsewhere. **Inspect** shows recent stops in new sessions. Under **Starting place, size and robe**, move someone to a landmark, adjust their [body size](physics.md#body-size-in-a-shared-room) or tint their costume. Familiar voices and places affect what the person recognizes. A custom [room and cast](settings.md) can replace the palace. **Export cast** stores a local copy. A rehearsal or preview exercises movement without interpreting the goal text.

Under **Local visits** give a resident time at a place they know. The first field sets the time to spend nearby. An optional delay makes another visit attractive after they finish. They can still visit for other reasons. Choose **Preview movement**, then **Inspect** to watch the remaining time, or press **G** to take over and interrupt. When you hand control back the resident remembers unfinished visits. Subscription decisions are independent of this local plan.

**Keep pace with someone going my way** lets an interactive local resident join a walker visible ahead for a short stretch. She can draw level when she sees enough space and fall behind in a narrow passage. The Qing attendant starts with this preference. This depends on [what she sees](cognition.md#choosing-to-walk-together). She may join another passer and can lose sight of them. Rehearsals and subscription agents do not use this automatic choice.

In the same panel, **Seek company** makes a place more inviting if the resident remembers hearing people talk there. **Prefer quiet** has the opposite effect. The inspector shows **Recent stops** and the time of the last clear voice at each one. This is where the listener stood. The speaker could have been on the other side of a screen, and might have left by now.

**Local conversation** lets you write short greetings and acknowledgements in any language for **Preview movement** and **Try this role locally**. A face-to-face greeting or a nod to a nearby speaker can prompt a line. They can keep quiet. These are literal lines you supply, with no interpretation of the other person's meaning. Both lists start empty and stay out of rehearsal and subscription requests. Save the cast to keep them for another day.

A subscription run sends each participating agent’s first-person images, local speech, background, goals, requested memories and selected personal history to the model service. Keep private data out of experiments you do not want sent. **Stop calls** stops new requests. Already reserved calls, speech and movements can take time to finish. Pausing or closing the viewer leaves the host running. The host has its own quota counter. Two preliminary image checks, follow-up decisions after private reads, invalid replies and retries count. Stop the terminal with Ctrl+C after recording finishes.

### Choose who uses the model

By default all five participate. In **Setup** switch on **Keep this resident on a local routine** for any person who should walk and listen without model requests. The equivalent cast property is `"routine": true`. Their controller checks their activity, familiar destinations, [previous stops](cognition.md#choosing-where-to-go), effort and heard phrases. It can walk, look around, glance at speech and nod. It cannot interpret a free-text goal or give an improvised reply. Their private packet stays local, including their own images, background and goals. People around them may see or hear them. Those observations may enter the other people's requests.

With three out of five set to local and a 90-second window at a five-second gap, the estimate becomes 44 calls including checks, compared with 106 when all five participate. All five still use private sensors and storage. With everyone local, use **Record rehearsal**. The subscription button is disabled. In a mixed rehearsal, simulated requests exercise the same count and stop rules as a subscription, and local choices stay outside those counts. The entire recording ends together after outstanding work settles.

`.venv/bin/python -B -m unittest tests.test_mixed` uses a local stand-in with measured latency alongside a routine. It checks input isolation, delivery in clock order and replay without rerunning the controller. In two 20-second Qing rehearsals, both runs recorded 20 turns, 760 private views and 117.8 MB. With three local, eight decisions used the stand-in and twelve used the local routine directly. With everyone local, all twenty used the routine. The physical replays matched 152 poses each. The subscription savings above are projections. No hosted comparison has been done with mixed roles.

## Look around

| Control | Effect |
| --- | --- |
| **A** or **Auto** | Let the spectator follow speech and movement. Drag or zoom to take control. |
| **1**, **2**, **3**, **4** | Court, follow, portrait, exterior roofs. Exterior is for the built-in palace. |
| Click a figure or role, or use left/right | Select a resident. Try the fifth figure in the opening routines to enter the north hall. |
| Drag, scroll, Shift-drag | Orbit, zoom, pan. **H** hides the controls. |
| Space, **R**, timeline | Play or pause, restart, seek a recording. Live sessions buffer until the next update. |
| **M** or speaker | Hear footsteps, sliding and impacts from the selected seat, including your own movement. Starts muted. Speech stays in captions. |
| **F** or **5** | See through the selected resident’s eyes. Captions show only audible speech. Left and right switch people, **F** returns to follow. |
| **I** | Inspect the selected person's evidence. A recording shows the dated decision view. A local routine shows a new first-person render. |
| **L** | In a recording, search spoken words, roles and object contacts. Select a line for **Within earshot**, then a listener to follow them. Select an object contact to check a claimed success. |

The **First person** view renders every displayed pose through the same head socket and lens as the resident’s camera. It retains the whole 16∶10 picture, including on narrow screens. The continuous view is a spectator reconstruction. **Inspect** shows the actual decision picture at its original time. In new recordings it can show a second [earlier picture](cognition.md#fleeting-sights-between-decisions) from the same request, such as a head movement that has already finished. To compare two people on the Qing recording, pause around 00:04 and use the arrows. The consort can recognize the voice, the maid hears words from ahead and the supervisor gets no line. New sessions can deliver only parts of a line. Faint and overlapping sounds may be unintelligible.

Private images and role details are for the viewer. No other resident gets the inspector, spectator camera, ledger or omniscient timeline. The **Within earshot** panel [reconstructs the sound](../src/day/audience.ts) at each listener as a line was spoken. It can show missing words, a faint voice, competing voices or silence. The result describes sensory access. A resident may misunderstand, forget or ignore the words. Older sessions delivered a whole line on its first tick. Use `node tests/day-audience.mjs DIRECTORY` to compare these estimates with the saved sensory signals. The camera may cut away a wall or tree while every private camera still sees the intact obstruction. Speech appears as timed captions. Hearing and voice familiarity are simulated. There is no recorded voice track.

In new agent sessions a [normal reply](cognition.md#waiting-for-a-pause) can wait up to three seconds while someone else is speaking nearby. The speaker can move in the meantime. **Inspect** shows a prepared reply waiting. **Dialogue** shows when it began and how long it waited. A call or whisper can interrupt. The earlier recorded days keep their original timing.

## Take part locally

From **Routines** or **Preview movement**, select a resident and press **G** or **Take part**. For a fresh start pick the resident in **Setup** and click **Try this role locally**. A play or pause affects all bodies. The others continue their local routines whenever the clock runs. You can switch with the arrows or the role list. Press **G** again or use **Watch** to leave. Handing back control finishes the last movement before returning to the routine. The spectator stays passive while the launcher is still recording.

In a finished recording, **G** or **Take part here** opens a local copy at the displayed instant. The original stays available under **Recording**, which returns to that resident and time, paused. Try stepping in just before a pickup. Let the hand finish or press **X** before contact. The copy keeps the bodies, layout, running clock, carried items and any motion underway. Other residents begin fresh routines once free. No private model notes, pending requests or future decisions are imported. Older recordings without exertion start everyone rested. You need the original layout for a custom room.

- Try **清宫 · Qing court → 近身宫女 → Try this role locally**. Choose **Pick up** and tap the folded fan, then **Move… → Chamber desk**. Once there, use **Set down** on the desk. The hand has to reach the actual surface. Press **X** to stop. A contact already made persists.
- **Pick up** and **Accept** can [follow small movements](cognition.md#correcting-a-reach-in-flight) of a visible detail while you act. A turn away, an obstruction or a fast move can spoil the aim. **Stop** cancels the movement.
- To see [the dynamics](physics.md), hold something in your selected hand and choose **Move… → Let go**, **Toss gently** or **Throw forward**. Aim the toss by turning your body. To nudge a loose object, choose **Tap or kick**, a side, **Hand** or **Foot**, and the effort. Tap its surface. For a foot contact, stand within about half a metre and drag down to look near your shoes. The first physical surface can get in the way.
- To change hands after picking something up, choose **Move… → Change hands**. You need a free hand and room to bring both hands together. The hand selector follows the item at contact. Save and open the recording to find the exact moment with **L**.
- To walk with someone, start as **常在**, pause with **Space**, choose **Follow** and tap the gold robe straight ahead. Resume. Keep the person in sight. The [visual track](cognition.md#following-on-foot) can last twelve seconds. **Position** lets you set a distance or choose **Walk beside** before tapping. Press **X** or choose a new gaze to break off.
- In a fresh palace choose **Start at → Chamber · right screen** and **Try this role locally**. Choose **Close** and the right hand, then tap the dark recessed pull. Once the panel stops, try **Open** from the new view. Only a completed opening or closure appears in the journal. Stopping partway leaves a real gap. After reopening the right screen, tap **Q** to turn from the jamb toward the opening. Hold **W** to step through.
- Tap **W A S D** for a short step relative to the body. Hold to keep walking. The body turns toward the direction you choose. Use **Q E** to turn or hold one while walking to curve.
- Start with **Shift + W A S D** to [keep facing the same way](physics.md#moving-without-turning). Step back from a desk with **Shift + S** or move sideways to get a different angle on someone. On a touch screen use **Move → Step left**, **Step right**, **Step back** or **Step forward**. A direct step stops at a wall. A tap on a destination can find a way around it. Drag in the picture to look, or use **Look here**. When the eyes turn aside, an arrow points back toward the body's heading. Press **C** or **Look ahead** to face forward. **Walk here** needs a clear floor point. **Approach** uses the visible edges to [find room to stand](cognition.md#making-room-to-reach). Allow for a small sidestep or a slightly longer stopping distance. A moving target can leave before you arrive. The place list contains only familiar destinations. **Move…** includes nodding, shaking the head, bowing and holding out an item. A second person can accept a reachable offer. A [nearby listener](cognition.md#listening-during-local-play) may stop, look at you, nod and resume a walk. Try **Point** on a spot to either side while a nearby resident is looking your way. An idle observer may [glance aside](cognition.md#following-a-visible-gesture). Try a nod while facing someone who has paused nearby. They may [look back or dip their head](cognition.md#noticing-a-dip-or-a-turn). Local routines do not make semantic judgments about speech or gifts.
- **Enter** or **Speak** opens the speech field. Choose the volume. Only audible portions of a line reach the others. Someone already speaking must finish before a new line starts. **Space** pauses outside text fields. On a touch screen use the visible controls.
- Load [lettering.json](../tests/fixtures/lettering.json) as a layout with [workers.json](../tests/fixtures/workers.json) as the cast. Choose the first resident. With **Write** selected, type a short line and tap the centre of the green surface. The tool holds six units of pigment. Each completed mark costs one unit.
- **Save** exports a local `day.json` with the cast including private goals, actions, speech and physical checkpoints. It keeps roughly the last ten minutes and the absolute clock. The oldest partial utterance may lack a caption. Open the file using the folder button or **Recordings → Open a file**. Use **L** to inspect speech and contacts, **F** to revisit a view. The local tape stores no model decisions or pictures. Save before restarting or loading a new scene.

Run `node --test tests/practice.test.ts tests/resume.test.ts` and, after `npm run day:build`, `node tests/day-practice.mjs`, `node tests/day-guide.mjs` and `node tests/day-continue.mjs`. The same [motor adapter](../src/perception/actions.ts) resolves a click on the displayed first-person image and a model's aim on a supplied exposure. The depth read for a click expires immediately. Tests vary the visible object, repeat behind a screen, reject stale and borrowed views, replay the movements, check listener audibility and open a saved run offline.

## Demonstrate a short activity

In **Setup** choose a resident, expand **Local demonstration** and press **Demonstrate**. Start with **清宫 · Qing court → 近身宫女**. Choose **Pick up** and tap the fan. Wait for the hand to show **holding** and the movement to finish. Use **Move… → Chamber desk**. After arriving, select **Set down** and tap the bare tabletop. **Keep & watch** attaches the example to that role in Setup and starts a fresh preview. **Inspect** shows the step or a reason for stopping. Try another first-person view with **F**. Use **Setup → Export cast** to keep the example after closing the viewer.

- Give one movement at a time. **WASD** asks for one step without turning in this mode. **Q** and **E** turn 45°. Dragging changes the direction of a look. **Move… → Wait 2 seconds** can give someone else time. Speech uses your literal words. Following a moving person is available in free play.
- **Retry** starts over. A failed movement or **X** during an action closes the example at the preceding step. Keep the completed part or retry. **Discard** or leaving the role drops the unkept example. **Remove** in Setup clears a kept example. Starting a replacement leaves the previous example intact until you keep the new one.
- Each resident with an example tries it once when you start **Preview movement**, then chooses their own activities. They use a [fresh eye image](cognition.md#trying-a-demonstrated-activity) for every visual aim. They can lose a detail or mistake a similar one for it. Changing an object’s position, the room or where they start can change the outcome.
- A lesson contains up to 16 movements, small picture samples, relative directions, speech or writing and familiar place names. These belong to the local cast and any recording saved with that cast. The launcher omits them from both kinds of host request. The Python CLI expects a cast without browser-only fields. Continuing a completed recording does not start the lesson over.

Run `node tests/day-teach.mjs` after building. The test demonstrates a pickup and release in the offline viewer, saves and reimports the example, checks the physical replay and tries a replacement on a narrow phone display. Run `node tests/day-launcher.mjs` with the default rehearsal to check that the submitted request and returned recording contain no local demonstration.

## Run and save locally

From the project root use a **new** output directory for a new performance. The commands below never use a subscription.

```sh
npm run day -- --cast src/day/qing.json --seconds 30 --turns 7 --interval 5 --limit 40 --out test-results/day/demo
npm run day:cost -- test-results/day/demo
npm run day -- --replay --out test-results/day/demo
node tests/day-replay.mjs test-results/day/demo
npm run day:build -- test-results/day/demo/day.json test-results/day/Demo.html
```

The standalone `dist/Court.html` contains the local routines. Only the extra file `test-results/day/Demo.html` embeds the recording. In the launcher, **Recordings → Agents** lists saved model-driven sessions first. On this checkout, pick **常在** with a 90-second window or **Consort** with a 60-second window. These open with **Auto** on. The **Rehearsals** tab lists local runs separately. The index reads role labels, time and call totals from completed sessions directly under `test-results/day/`. **Open a file** and the folder button in the standalone viewer accept any compatible `day.json`. The launcher also offers a download when a run finishes. A recording gives a spectator the saved evidence and personal notes. Keep these files local.

For a subscription run use the explicit launcher button or add `--live` to the first command with a fresh output path after installing the wrapper and running `npm run test:perception`. The launcher prepares the two probe images itself if needed. `--people` takes the first one to five residents. The CLI limits each person's turns, the decision window and total attempts separately. `--interval` sets the minimum time between that person's decision openings. `--speed 0.75` advances three quarters of a simulated second per measured second of inference. A quiet interval can be advanced quickly. The wall time for a recording also includes rendering, local processing and the completion of work still underway at the end of the decision window.

Each session directory holds the attempt ledger in `run.sqlite3`, one history per resident in `private/`, physical and sensory evidence in `archives/` and a spectator recording in `day.json`. Keep the directory together for host replay. Use `--replay` with the original directory to verify the request stream against recorded responses and the original timing. Replays require the corresponding code, assets and rendering environment. Ordinary playback from `day.json` is independent of credentials and the host. Recordings, edited casts, local sessions and movies under `test-results/` are ignored by Git.

**Compact recording** or `--compact` keeps the ledger, replies, decision pictures, physical archive and viewer file. It omits the separate full histories at the end of a new run. The ledger and viewer still contain private information. This saves disk space after recording. Budget for normal temporary storage during recording or replay and the same inference usage. With compact recording off, all histories are retained by default.

- To reconstruct missing histories without calls, use `npm run day -- --replay --out DIRECTORY` on the original code and renderer. The host verifies each history against its recorded signature before installing it. A different browser or GPU can change the pixels and prevent recovery. Keep full histories if you need every exposure for research.
- Add `--compact` to the replay command to verify without installing histories. Neither command deletes existing histories.
- A 90-second Qing rehearsal with 90 recorded choices and 3,160 private exposures retained 53.7 MB instead of 448.8 MB. All five histories reconstructed and the ledger, archive and viewer files were byte-identical after repeated verification. Reproduce with `.venv/bin/python -B -m tests.compact --seconds 90`. The exact sizes depend on the room, views and activity.

## What the recorded trials cost

These were five-person runs with the local wrapper reporting `gpt-6.3-astra`. Times are seconds. Disk is decimal MB of ledger, private databases, archive and viewer recording. Their decision windows ended before the last actions finished.

| Run | Decision window | Final time | Decisions | Attempts | Images sent | Reported tokens | Median / p90 wait | Disk |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First gallery | 25 | 33.5 | 35 | 52 | 131 | 178,624 | 3.72 / 4.86 | 313 |
| Second gallery | 60 | 63.5 | 70 | 90 | 230 | 317,513 | 3.64 / 4.77 | 488 |
| Qing | 90 | 94.83 | 89 | 102 | 195 | 349,524 | 3.64 / 4.58 | 874 |

All three used 244 attempts, 556 images and 845,661 reported tokens combined, with zero retries. The Qing session included two probes and eleven follow-ups, with 342,028 input tokens and 7,496 output tokens. That works out to 68 attempts and 233,016 reported tokens per simulated decision minute in this particular session, including checks. These are observed request counts and usage receipts. They do not establish a dollar price, a plan allowance or the cost of a future run.

Check **Setup → Usage by resident** on a saved performance. Run `npm run day:cost -- DIRECTORY --json` for the machine-readable breakdown. Offline rehearsals use no subscription calls. New runs avoid duplicating most camera samples in the archive and use [lossless RGB images](cognition.md#storing-the-pictures). A 90-second local rehearsal including additional movement to settle used about 608 MB. The private histories still dominate disk use.

New situated days [discount visual changes caused by moving](cognition.md#what-changes-when-i-move). On a quiet local walk, two decision requests replaced seven. Most turns in the earlier conversations also had another reason to open. Keep the original budget assumptions for a new run.

### Estimating a new session

The launcher budgets one opening per resident per interval, 15% extra calls for reads and two image checks, up to the call cap. It displays a rough range. The two image probes used 249–264 tokens each. Among the 238 other calls across the three runs, the 10th and 90th percentiles were 2,939 and 3,951. Newer sessions have more actions. Adding just the change in instructions at the low end and also the change in serialized schema at the high end gives a [planning range](../src/day/estimates.json) of 3,400–5,900 tokens per non-probe request. For five people with a five-second gap and 90 seconds, this gives 106 requests and 354–615k tokens with a sufficiently high cap. Changing three to local routines gives 44 requests and 143–249k tokens at the same settings. Reports arriving during a run replace estimates in the live status. Sessions with more images, longer replies, new actions or extra reads can fall well outside this range. Only the call cap is a hard limit.

To stop earlier, set **Optional token target** in thousands or pass `--target-tokens` in single tokens. For example, 100 in the launcher means `--target-tokens 100000`. Blank leaves the target off. A small target can close requests before everyone has had a turn. Allow about 31k for five simultaneous openings and the two probes. Local roles need no reservation. The launcher warns if the target looks too low for the starting group. The receipt ledger counts reports plus a hold of 5,900 for each pending or missing decision report and 270 per image check. An additional call, including a retry, needs room for its own hold in the same transaction. If it would exceed the target, the session closes to new requests and waits for outstanding work. An unexpectedly large response can overshoot. The rehearsal holds 5,900 tokens per decision and no subscription calls. It has no image checks.

Run `.venv/bin/python -B -m tests.budget_receipts DIRECTORY...` on the three earlier ledgers. Reapplying the rule to their recorded dispatch and reply order with a 100,000 target admitted 29, 29 and 30 attempts. The corresponding reported totals were 86,707, 88,649 and 90,193. Four, three and four calls were outstanding at those stops. The Qing recording with a target of 350,000 stopped at 100 attempts and 342,327, even though the complete 102 would have fit. The margin comes from holding estimates for work still in flight. This is a comparison of existing receipts. Future timing, responses and usage can differ.

The [shorter guide](../host/brief.py) keeps the full response schema except for display titles. Its instructions plus compact schema take 16,817 UTF-8 bytes, down from 26,190 for the same capabilities. Using `o200k_base` locally gives 1,224 + 3,082 text tokens, versus 2,747 + 3,719. The old hosted sessions used a more limited 695 + 1,738. This proxy omits images and replies and can differ from the service's serialization, tokenizer and billing. It cannot establish a reduction in billed tokens or improved behavior.

With both saved ledgers, `.venv/bin/python -B -m tests.brief GALLERY_DIRECTORY QING_DIRECTORY` compares the complete evidence, action definitions and validation for 188 saved replies. It supplies null for newer optional expression, head movement and interpretation fields. Add `--tokens` with a locally cached `tiktoken` vocabulary for the text proxy. To check the planning range after adding an action, use `--calibrate` with the three complete hosted directories. It adjusts the text size per recorded session, takes inclusive deciles across decision receipts and rounds outward by hundreds. No model request is made. An earlier quiet check or change in the view alone preceded an action or spoken line in 11 of 21 such openings, so these openings remain available.

### What happened

- In the first gallery run the attendant claimed a delivery she had missed. The command interface and approach guidance changed after that version. The original host for that early recording is at `3577d2c`.
- In the second, she took the folded fan at tick 277. An early attempt to put it down failed. At tick 2,079, 34.65 seconds in, the fan reached the chamber desk. Later conversation showed some confusion.
- In the Chinese-language run the consort walked roughly 30 m. The attendant picked up the fan, the consort declined it and suggested looking at the flowers, and a messenger asked about the person in charge. The five residents spoke 33 lines in all. Some repeated themselves. The fan stayed in hand.

The earlier recordings use the original court and two west rooms. The current routines add an enterable north hall and bench. Distant roofs are scenic. Only the protagonist has a new master. The other residents use independent poses and tints of that model. The [agent design](cognition.md) distinguishes prior hosted evidence from later tests with recorded decisions. The newer cues, beliefs, gestures, motion tracking and physical controls have been tested locally. Their effect on open-ended model behaviour still needs a fresh hosted comparison.

In the current local viewer a walker may [glance at someone passing](cognition.md#looking-at-someone-on-the-way-past), then look ahead again. The actor you guide stays under your control. The viewer uses only the resident’s own camera to trigger these glances.

## Film or verify

```sh
npm run day:record -- preview scripts/preview-shots.json Daylight
npm run day:record -- test-results/day/demo
npm test
npm run test:day
npm run test:cognition
npm run day:benchmark
```

The [recorder](../scripts/record-day.mjs) uses the local browser and FFmpeg to render silent H.264 at 1920 × 1080 and 30 fps. The two examples write `test-results/day/Daylight.mp4` and `Recording.mp4`. Use `--stills` for a local framing check. A session can take a camera JSON path and output name in the same positions as the first command. See [preview-shots.json](../scripts/preview-shots.json) for examples. Each cut gives a zero-based seat, mode, start and end in seconds. Optional `from` and `to` arrays specify framing height, yaw and tilt in radians, then X, Y and Z pan in metres. Use `caption: false` to hide the selected person's words. Filming uses public speech and the recorded physical scene. Add `--sound` for stereo mechanical noise at each selected resident’s ears. [The short motion check](physics.md#watch-the-control-check) has a working camera list for this.

Run `node tests/day-life.mjs --seconds 300 --qing --out test-results/day/walk` to record a five-minute preview through the same private cameras as the interactive page. Pick a fresh directory. Drop `--qing` for the opening routines. Change `--seed 109` to vary the walk. This check is offline. The saved `day.json` contains local movements and speech, including physical checkpoints for seeking. Use the recorder above with that directory to frame a clip.

For **Together**, start the first two residents by the chamber screens and leave their roles and goals unchanged. In the interactive recording, seek to 00∶10, choose **常在**, press **F**, then the right arrow for the other walker's view. **M** turns on the movement sounds. **G** continues locally. Choose **Recording** to go back.

```sh
mkdir -p test-results/day
node --input-type=module <<'JS'
import { writeFileSync } from 'node:fs'
import cast from './src/day/qing.json' with {type: 'json'}
cast[0].startAt = 'Chamber · right screen'
cast[1].startAt = 'Chamber · left screen'
writeFileSync('test-results/day/Pair-cast.json',JSON.stringify(cast,null,2))
JS
node tests/day-life.mjs --seconds 300 --seed 109 --cast test-results/day/Pair-cast.json --out test-results/day/companionDay
npm run day:record -- test-results/day/companionDay scripts/together-shots.json Together --sound
npm run day:build -- test-results/day/companionDay/day.json test-results/day/Together.html
```

The [41.8 s camera list](../scripts/together-shots.json) follows local decisions at `613ed01`. The first 15.8 s are continuous. In the five-minute recording the attendant joined a walk for 12 s. After drawing alongside, a run of footsteps caught the consort’s attention. Across five residents there were 64 walks, 516 m of travel, four greeting pauses, nine turns toward footsteps and no failed approaches. There were 4,060 colour views and 4,940 other depth samples. All 487 sampled replays matched. The Qing routines contain no authored dialogue. No model calls were made.

For **Company**, a 33.7 second silent cut of a five-minute Qing walk, use the [companion camera list](../scripts/company-shots.json). The opening 19.6 seconds follow the simulation clock continuously. The later cuts jump to a passing greeting and a return to the tree. From the interactive recording select **近身宫女** and press **F** to view the approach through her eyes. The camera list follows this seed and the local routine decisions at `5f3b4ee`.

```sh
node tests/day-life.mjs --seconds 300 --seed 109 --qing --out test-results/day/twice
npm run day:record -- test-results/day/twice scripts/company-shots.json Company
npm run day:build -- test-results/day/twice/day.json test-results/day/Company.html
```

With this seed the five local residents covered 532 metres. Their private cameras sampled 4,088 views. The attendant kept pace during two stretches totalling 13.25 seconds. The manager and messenger each noticed one resemblance to an earlier encounter. Two approaches failed. All 487 sampled replay states matched. There were no spoken lines or subscription calls.

For the 41.5 s **Morning** cut and a five-minute interactive companion, run the commands below. The [camera list](../scripts/routines-shots.json) assumes the opening English cast with working eyes and seed 109 at `40ca286`. Reuse the recorded file to keep the same actions on other hardware. The last seconds show the attendant stopping to listen at the garden rail. Seek to 02∶34 in the interactive replay or select the line in **L** to watch from another angle.

```sh
node tests/day-life.mjs --seconds 300 --seed 109 --out test-results/day/walkthrough
npm run day:record -- test-results/day/walkthrough scripts/routines-shots.json Morning
npm run day:build -- test-results/day/walkthrough/day.json test-results/day/Morning.html
```

At `d07a8ae` with the default seed the five Qing routines walked 920 metres in total, with three greeting pauses and eight nods. There were 104 completed walks, seven failed attempts and 3,703 camera samples. The opening routines originally used 4,004 samples and delivered the fan at tick 673. With a [check for a nearby listener](cognition.md#looking-up-before-speaking) they used 3,924 samples, spoke nine prepared lines and delivered the fan at tick 686. In each run all 487 sampled states matched after seeking backward. The checks cover reproducibility on this machine. A greeting is a visible response to a signal and cannot establish what either person understood.

The first five-minute trial with [local visits](cognition.md#leaving-and-resuming-a-visit) used the same seed and the second day rig. It covered 545 m, 67 completed walks and one failed walk. The gate attendant spent about 184 s near the gate and the consort 129 s near the tree, sampled twice per second outside walking. There were five greeting pauses and 487 exact replay comparisons. These observations illustrate the preset, with multiple changes since the original measurement.

On the M4 with Metal and Chromium 148 at 1920 × 1080, a four-second orbit averaged 120 fps with one, five or ten walkers. The five-person exterior also averaged 120 fps. Adding staggered first-person rendering, RGB compression and motion and gesture processing at six pictures per second per walker gave 110 fps with five people and 61 with ten. The 95th percentile frame times were 16.5 and 24.9 ms respectively. These are local measurements of the same rig in different wardrobes. They exclude the time spent transferring, storing and interpreting a picture on the host. Run the benchmark on the target device to check how well it handles the extra cameras.

The day checks use local loopback servers and Chromium WebGL. The launcher tests record short rehearsals in temporary directories. The checks can open earlier recordings in the library. Temporary sessions reject subscription starts. The cognition comparisons use temporary directories. `npm run day:benchmark` saves GPU and frame timing under `test-results/day/performance/`. For per-frame review of a particular saved session, run `node tests/day-camera.mjs DIRECTORY` and `node tests/day-replay.mjs DIRECTORY`. The gallery and the older experiments have their own [verification commands](../README.md#local-development-and-verification).
