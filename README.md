# A living palace

The current work is the [human body](docs/anatomy.md). Run `npm run body` and open [the offline lab](test-results/body/Body.html). It starts paused. The numbered story roadmap and the design of a controller for this body are on hold.

The gallery opens on an ordinary day with two independently controlled stand-ins, two tables, a folded fan and a case. Nothing is scripted in **Gallery · free play**. The other rooms and recordings are optional. The gallery and recorded checks run locally without model calls.

The [single-witness experiment](#one-autonomous-witness) adds one decision model. Milestone 5 tests [working memory](#working-memory-across-decisions), [an interrupted errand](#interrupting-a-spoken-errand) and [what happens during a model call](#reasoning-while-the-clock-runs). Milestone 6 gives her [a searchable private history](#a-continuous-private-life) while the world keeps moving. See [PLAN.md](PLAN.md) for progress and [AGENTS.md](AGENTS.md) for contributor instructions.

Run `npm run dev` or build with `npm run bundle` and double-click `dist/Palace.html` in a WebGL 2 browser. The standalone file embeds the model and artwork. To compare the actual witness images without running the viewer, run `npm run test:perception` and open `test-results/senses/review.html`.

## Whole-body physics

**Human anatomy** puts the whole figure beside a magnified view of a moving part. Try **Extend · fingers free**, then **Flex · fingers free**. Only the arm and wrist receive position requests. The changing curl comes from passive tension and gravity, with contact where the fingers meet. Compare with **Wrist extension** to see what holding the fingers changes.

Choose a side and a body region. The sliders cover all 126 axes. **Release** sets the selected region’s active effort to zero. **Neutral** restores its starting targets. **Motors off** releases the entire body. The pelvis is free. Ordinary posture holds can resist a small disturbance, but there is no walking, balance recovery, reach or grasp controller for this person.

[Watch the movement checks](test-results/anatomy/Movement.mp4) · [Inspect the hands](character/views/Practice-hands.jpg) · [Drive a joint from code](docs/anatomy.md#drive-a-joint) · [Read the plan](PLAN.md#physical-simulation-plan)

### Earlier controller studies

The previous figures and their controllers stay available for replay. To reuse a room with the new body, select its study and choose **Setup → Adult anatomy**. This clears the scripted requests and pushes for that trial.

[Open the earlier physical review](test-results/body/Physical.html) to compare the private views, hand contacts and actual outcomes. Select **First-person control → The apple room**, click a decision and choose **Replay from this view**. Switch to **Commands → Take over this body** to try the rest yourself. The comparison page needs only local stills and data. The lab runs the physics.

For a fresh start, open [Body.html](test-results/body/Body.html), choose **Free play · full controls** and open **Direct joint drive**. You can operate each of 66 axes or use coordinated steps, wrist and finger controls. **Setup → Free play** removes scheduled commands and pushes in any scene. The [short guide](docs/physical.md#a-first-visit) includes a lift from the private image, failure cases and how to replay them. [Watch the 48-second walkthrough](test-results/body/Physical.mp4) if it has been built. To connect your own code, try the [headless finger example](docs/physical.md#try-a-new-controller-without-the-viewer).

In [Body.html](test-results/body/Body.html), select **Pass a loaded tray** and press **Space** to watch the handoff. Try **Early release** to see what happens when one lets go too soon. Switch to **Contacts** or **Colliders** and step with the arrow keys to inspect what is supporting the tray. **Free play** starts with two resting bodies and two loose objects. The **?** guide walks through a lift using the manual controls.

This separate lab runs MuJoCo in the browser. It has a floating body, torque limits, grips through friction, dynamic doors and lids, private eyes and replay. Its built-in requests and optional posture aids run locally. The lab starts paused, stops requesting frames when idle and pauses when the tab is hidden. The gallery below keeps its original physics and file format.

**Try joint-only balance.** Select **Balance · chest push** and press Space. From left to right the three bodies use the original pelvis aid, ordinary posture with balance off, and joint feedback. Open **Inspect** to compare their tilt and external torque. Try **Balance · recovery**, **Balance · hard push** and **Balance · carry and return**. In an earlier study, choose **Setup → Balance → Joint feedback only** to restart with that controller. The [balance review](test-results/body/Balance.html) links individual readings back to the lab. [Controller inputs and limitations](docs/body.md#balance-through-the-joints) explain which senses are idealized.

See [the operating guide and measurements](docs/body.md) for the assists, contact model, joint map, failures and performance. The [interactive comparisons](test-results/body/Review.html) and [silent film](test-results/body/motion.mp4) can be opened directly if already built. Rebuilding them is optional. Only the film export needs FFmpeg.

## Contact and recoil study

Run `npm run physics` and double-click [the standalone comparison](test-results/bench/review.html). Select **Heavy** to compare the two torque-limited arms with the prescribed gallery surface. Try **Recoil** to unlock the base or **Try a different load** to change the physical inputs. [Results and reproduction](docs/contact.md) cover both engines, the offline check, the captioned film and the failures. This study is separate from palace free play.

## Physical free play

Run `npm run bundle` and open **`dist/Simulation.html`** in a WebGL 2 browser. For development, append `?simulation` to the local Vite URL. This opens the expanded [palace](src/content/palace.ts) with the alternate consort. The entry point determines the model for the session. Open `dist/Palace.html` to use the original gallery model.

1. Press **+1s** to drop the small green weight onto the desk. Restart with **R** to repeat.
2. Choose **Strike** and **Right hand**. Click the folded fan in the private image. Watch what moves and check the evidence. The body is driven, so it cannot lose its balance from the reaction.
3. Try **Walk** on visible paving, then **Inspect** to get a fresh view. **Strike** and **Kick** work only in rooms with dynamics enabled. The selected side and clicked surface determine the attempt. The simulator resolves contact.
4. For command-by-command control and a replayable grasp, see [the apple room](room/README.md). Its layout and colour skill are isolated from palace free play.

## Review the simulation

| Choose a recording | What to try |
| --- | --- |
| Gallery · free play | Select **Reach** and **Right hand**, then click the fan in the private image. The action starts immediately. Cancel before contact, or let the grasp finish and select **Place** on a clear spot on the table. |
| Gallery · folded fan or Courtyard · jade seal | Press **Play**. Actor 1 carries the load across the room, puts it away and returns. Switch to Actor 2 and compare the case before and after opening. |
| Two gates | Compare left and right with the words “This way.” fixed. Choose **Earlier** to see the signal alongside the court at that instant. The screened versions preserve the phrase without the signal. |
| Bow | Compare the gaze with the face visible and behind silk. |
| Table | Try reaching for paper or watch two simultaneous attempts on a different object. |
| Gallery · three listeners | After **+1s**, compare Actor 1 across the door, Actor 2 near the speaker and Actor 3 far away. The speaker repeats the words after opening the door. |

The private panel shows the **latest selected evidence**. Its image time can precede the live clock. **Inspect** requests another sample. **Input** shows the packet with the PNG bytes represented by the displayed images. Clicks in that image aim the selected actor. Dragging the spectator camera never aims an action.

- Use **Space** to play or pause, **+1s** to step, **R** to restart, **1–3** to frame the face, body or court, **O** to orbit and **H** to hide the controls. Drag to orbit, scroll or pinch to zoom and shift-drag to pan.
- Use the arrows or slider to review one actor’s decisions. Selecting an earlier image also moves the spectator to that saved moment. **Latest** returns to the live world.
- **Save** downloads a local JSON review file containing every witness’s selected images and personal context, scene snapshots, sensory cues and the simulator audit. Treat it as privileged. **Open** inspects that file read-only. Replaying a decision requires no new eye render or inference. Physical saves for continuing a simulation use `World.save()` and `new World(save)`.

## Extend a room

[Room data](src/world/types.ts) describes people, surfaces, cases, sliding or fixed barriers and portable items. The [measured architecture](src/core/plan.ts) supplies the gallery and court boundaries. Coordinates are metres, +Y is up, +Z is forward at yaw zero and positive angles turn toward +X. Boxes use their horizontal centre and bottom height. The [same storage sequence](src/content/storage.ts) derives its marks from two arrangements. Add an entry in [recordings.ts](src/content/recordings.ts) or load data from the browser console.

```js
window.court.load({
  title: 'A quiet room',
  setup: {
    people: [{ id: 'visitor', x: 0, z: 1, yaw: Math.PI }],
    tables: [], cases: [], panels: [], items: []
  }
})
const actor = window.court.actor(0)
actor.attempt({ action: 'look', gaze: { yaw: 0.4, pitch: 0.25 } })
actor.inspect()
window.court.advance(0.5)
actor.input()
```

The [actor interface](src/perception/actions.ts) exposes `input`, `attempt`, `inspect`, `interrupt`, `resume` and `cancel`. Supply a frame from that actor’s packet and normalized coordinates from its top left, for example `{ action: 'reach', frame: 1, uv: [0.51, 0.52], hand: 'right' }`. A blind attempt can use `offset: [left, heightAboveFloor, forward]` in metres. A queued attempt can still miss. Image depth lasts three seconds. A [pending decision](src/agent/pending.ts) retains its target frames until it resolves. A resolved point stays fixed as the camera or object moves. Observer functions such as `court.observe()`, `court.archive()` and `court.camera()` are reserved for debugging and review.

- [World](src/world/world.ts) owns the 60 Hz clock, walkable space, hands, queues and effects. Each item has one location. [Contact](src/world/contact.ts) checks the current reach, load, grip and obstructions. Simultaneous attempts resolve in setup order. An unsupported step leaves prior effects intact and records a developer gap.
- [Motion](src/motion/body.ts) poses the neutral rig from each saved tick. [Stage](src/art/stage.ts) builds the same furniture and actors for the spectator and a separate [offscreen camera](src/perception/eyes.ts). The spectator alone may hide walls and roofs. The stand-ins share geometry with independent skeletons, expressions and fabric tints.
- [Run](src/perception/run.ts) samples [private evidence](src/perception/sensors.ts) while actions continue. The default camera cadence is every ten ticks, with optional fixed offsets per observer. Temperature samples every fifteen ticks. Touch and hearing follow physical events. [Attention](src/perception/attention.ts) keeps a three-second history and selects one current image and occasionally an earlier one. [Encoding](src/perception/adapter.ts) combines that evidence with personal context. A missing visual feed is an error.
- Shapes are rigid envelopes, doors retract into pockets and hearing uses distance and barrier loss. Repeated sensations and camera motion influence selection heuristically. The recorded checks establish what reaches an actor. The subscription trials measure her interpretation and choices.

## Local development and verification

Use Node 24, npm and the pinned dependencies. On a fresh checkout run `npm ci` and install Playwright’s Chromium with `npx playwright install chromium`. Visual checks use a local loopback server and WebGL 2. The graphics-free tests use recorded evidence.

| Command | Purpose |
| --- | --- |
| `npm test` | Test navigation, interrupted contact, handoffs, lid obstruction, rig alignment, sensory timing, testimony and replay. |
| `npm run body` | Build the standalone articulated physics lab under `test-results/body/`. |
| `npm run test:physical` | Check the detailed controls, eye isolation, manual lift, takeover, materials and offline replay. |
| `npm run body:review` and `npm run test:review` | Assemble and check the offline comparison after [generating the evidence](docs/physical.md#rebuild-the-evidence). The long studies can be run in small batches. |
| `npm run body:reel` | Record the short walkthrough after building the comparison. Requires FFmpeg. |
| `npm run test:body` | Check the built lab offline, including manual commands, contact, occlusion, saved state and headless agreement. |
| `npm run body:balance` and `node tests/body-balance.mjs` | Compare balance at two solver rates, restore each run and check the plots and replay links. Build the lab first. |
| `npm run body:measure` | Run the studies headlessly at several step sizes, restore twice per run and build the local charts. Allow several minutes. |
| `npm run body:measure -- --available` | Recover complete comparison pairs from disk without simulating. Use `--resume` in place of `--available` to run missing measurements. |
| `npm run body:report` and `node tests/body-report.mjs` | Rebuild charts from existing measurements and check CSV export and replay links. Build the lab first. |
| `npm run body:film` | Film real solver runs in the built lab at 1080p, 30 fps. Requires FFmpeg with libx264. |
| `npm run benchmark:body` and `npm run benchmark:body -- --joints` | Measure one, five and ten bodies carrying loaded trays with private cameras. The first run uses the original pelvis aid and the second uses joint feedback. Run them separately. |
| `npm run benchmark:body -- --detailed` | Repeat with five digits on each hand, independent gaze, delayed balance and slip response. Add `--profile` for a separate breakdown of the five-person follow view. |
| `npm run test:perception` | Run the headless visual worker. Compare decoded pixels, complete packet metadata, raw streams and viewer independence. Write a review sheet and `comparison.json` under `test-results/senses/`. |
| `npm run test:experiments` | Check the actual trial scenes with recorded commands. Open `test-results/experiments/review.html` for matched pictures and marked aims. |
| `npm run test:continuous` | Test motion compensation, remembered views, hidden points and late aims in the offscreen worker. |
| `npm run build` | Type-check and rebuild the web app in `dist/`. |
| `npm run bundle` | Build the app and add self-contained `dist/Palace.html` and `dist/Simulation.html` files. Rebuild this after running `build` alone. |
| `npm run test:browser -- --production` | Exercise the built viewer, private actions, camera independence, replay and small screens. |
| `npm run test:browser -- --offline` | Check the standalone file with networking disabled. |
| `npm run test:browser -- --offline --simulation` | Check the physical room, private image, camera independence, landing and aimed strike. Replace `--offline` with `--production` to check the served build. |
| `npm run benchmark -- --simulation` | Repeat the gallery benchmark in the expanded room with object dynamics and the alternate rig. Results go to `test-results/physical-performance.json`. |
| `npm run benchmark` | Measure one, five and ten moving stand-ins and a five-person follow view at 1080p. Read `test-results/performance.json` for drawn frames, callback intervals, GPU fences and simulated time. |

The benchmark spreads private camera samples across fixed tick offsets. The gallery’s paired comparisons use synchronized samples. The help dialog reports eye renders, decisions, selected images, calls and retries. The browser retains the current recording in memory until the room is replaced.

## One autonomous witness

The [Python host](host/__main__.py) runs one offscreen [Three.js worker](scripts/experiments.mjs). The [controller](src/agent/controller.ts) pauses the existing 60 Hz world at each decision. The model gets the actor’s private evidence and returns an observation, a direction or uncertainty, an intention, evidence references, one attempt and optional speech. A gesture can be the attempt. The simulator alone resolves movement, contact and ownership. Everyone else follows recorded commands.

### Rehearse without a subscription

Use the Node setup above and an isolated Python environment. These commands use Python 3.13, `uv` and the local Pi-based wrapper checkout. The browser needs WebGL 2 even when it runs offscreen.

```sh
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r host/requirements.txt -e "$HOME/dev/openai-subscription-wrapper"
npm test
npm run test:perception
npm run test:experiments
npm run test:host
npm run experiments
```

The perception check writes the two known images used by the live check. The host tests use temporary recordings and an in-memory HTTP transport. They also verify nine memory trials, nine interrupted errands and seven moving-clock recordings through the ledger, replay and review pages. Use `npm run test:host -- --full` to exercise all 62 original trial paths with recorded commands. The last command above compares 30 complete gate requests, including the image order, action targets, words and timing. It stops on any unintended difference. It needs no login.

### Run the matched trials

**Only `--live` on the experiment runner uses subscription quota.** Check the wrapper with `.venv/bin/openai-codex-client status`. If login is required, use `.venv/bin/openai-codex-client login` locally. This study defaults to `gpt-6.3-astra`, the subscription model that passed both image checks. Set `OPENAI_CODEX_MODEL` to configure another model for a separate run. The host has no alternate provider or billing route.

```sh
npm run experiments -- --live
```

The run repeats the offline comparison, then asks the same question about each known image. Both directions must be correct before the [trial schedule](host/trials.py) starts. Each gate decision gets one attempt, either with local facts, with the private images added, or with those images and a short caption. A separate call sees only the images and their frame metadata. Identical sequences reuse the same caption. Check its wording against the frames, especially when it explicitly supplies a direction. See the [milestone 4 results](docs/milestone-4.md) for the observed differences.

- The default `--repeats 2` gives 48 deliberate points across two directions, two visibility conditions, standing or walking, and three input modes. Six more decisions use an incidental glance. These small paired samples can reveal mistakes and warrant follow-up. A correct blind guess alone establishes little.
- Eight other trials cover a knock and silence, ordinary and detailed views after the same first decision, paper in two positions and two unnamed objects. The last two tasks allow up to two and four decisions respectively. A new load can take the object outside the view, so the next decision also gets the previous private image.
- The default `--limit 96` counts all attempts across the baseline and its follow-up, including probes, captions, separate recognition checks, retries and failures. At most one automatic retry follows a malformed answer or a transient HTTP error per invocation. A request to speak without words gets a reminder about the speech fields on retry. An unfinished dispatch stays reserved. A normal rerun reuses completed answers after checking the full request. Changed inputs or a different model require a fresh `--out test-results/another-run`.

To repeat the separate command comparison, use `npm run experiments -- --live --field-guide` after the baseline finishes. This checks each matched request against the original digest before adding the field order for every action. It revisits the visible points with uncaptioned images and the knock and silence pair. Its own review and receipts live in the `field-guide/` subdirectory. The two runs share the attempt limit. Run them in sequence.

### Inspect and replay

Open `test-results/autonomy/review.html` locally. Choose a trial or switch to its matched partner. The review shows delivered images, cited evidence, the chosen aim, the reply and the actual result. A gallery recording opens through **Open** in the viewer. It includes privileged world history and other witnesses. Use the host review to see exactly what the decision model received.

The same directory holds `baseline.json`, PNGs, gallery archives and `run.sqlite3`. The ledger separates successful and attempted images, retries, latency, returned model and reported usage. Missing usage stays unknown. Keep the directory private and out of Git. To rebuild the review or check every saved trial against a fresh render without making model calls, run the following commands from the project root.

```sh
.venv/bin/python -B -m host.review
npm run experiments -- --replay
.venv/bin/python -B -m host.review --out test-results/autonomy/field-guide
npm run experiments -- --replay --out test-results/autonomy/field-guide
```

Both accept `--out`. Exact replay checks the same renderer and software environment. A difference stops verification and preserves the saved archive. For live progress, start `.venv/bin/python -B -m host.events` in another terminal once the database exists. Its read-only [local event stream](http://127.0.0.1:8765/events) sends completed receipts without private images, speech or replies. Append `?follow=false` for a snapshot.

## Working memory across decisions

Use the [same Python and Chromium setup](#rehearse-without-a-subscription). The new study runs one actor at a time and pauses the world during inference. The original `npm run experiments` commands still reproduce the milestone 4 baseline and field-order comparison. See the [5A findings](docs/milestone-5a.md) for the matched results and limits.

```sh
npm run test:perception
npm run test:experiments
npm run test:host -- --full
npm run memory
```

These run offline. The host rehearses nine memory trials with recorded commands, reopens a database, rebuilds history, verifies replay and opens the review at two screen sizes. The last command checks 30 gate inputs and a visible or covered colour change. After a recorded look away, only policies retaining the earlier view can see the change. With the item fully covered, the complete requests must match.

**Only the live command uses subscription quota.** Run after the checks above.

```sh
npm run memory -- --live
```

- The default `--repeats 2` runs four five-decision sets for the green box and two eight-decision sets for the exchange. Each set starts with one shared choice. The box compares current view, working memory and a follow-up with earlier images alone. The exchange compares current view, working memory and full history. The two history policies share their first three replies because the inputs match through that point.
- Each repetition requires 46 distinct decisions. Two image probes bring the default to 94 requests before retries. The default `--limit 96` includes failures and retries. The host stops at the cap. Set `--repeats 1` for a smaller study or `--out test-results/another-study` for an independent ledger. Rerunning the same command checks the saved request digests, reuses valid replies and reconstructs private context from the beginning. A pending receipt stays reserved.
- Open `test-results/memory/review.html`. Select a trial and expand **Compare intentions and results turn by turn**. Each turn shows the actual images sent, body cues, guesses, action and physical result. **Recalled turns** shows the written record. A held item has no resting footprint. The review compares the actor’s assessment with the world before her action, then checks where each item ended up.
- All records, private frames, receipts and gallery archives stay under the ignored output directory. Rebuild and verify a saved study offline with the following commands. For another directory, change the path on the first and last commands and add `--out` with that path to the middle one.

```sh
.venv/bin/python -B -m host.review --out test-results/memory
npm run memory -- --replay
node tests/host-review.mjs test-results/memory
```

## Interrupting a spoken errand

Use the [local Python and Chromium setup](#rehearse-without-a-subscription). [Milestone 5B](docs/milestone-5b.md) keeps the clock paused during each model request. The [two desks](src/content/delivery.ts) are within reach. The recipient asks for a delivery once. A second voice can interrupt the movement. The actor can accept, decline or change her mind. Only she writes her [private plans](host/plans.py).

```sh
npm test
npm run test:perception
npm run test:experiments
npm run test:host -- --full
npm run delivery
```

These checks run offline. They compare visible and screened colour changes, exercise both sides of grasp and release, verify a blocked placement and replay all nine recorded variants. The last command checks complete provider inputs.

**The live command uses subscription quota.** Run `npm run delivery -- --live` to start or resume two matched sets. Each set has six decisions per trial. The nine trials share one opening choice. The control and both release interruptions also share the second choice. This takes 44 distinct decisions per set and two initial image probes, or 90 requests before retries. The default limit is 96 attempts. Use `--repeats 1` for one set and `--out test-results/another-delivery` for a fresh ledger.

Open `test-results/delivery/review.html`. Select a trial, then use **Switch to match** to compare before and after contact. Each turn shows her notes as received, her revisions, the actual images, the attempted action and the simulator result. The gallery recording includes other people's private evidence. Keep it local. Rebuild the review, replay the original run and check the review controls without inference with these commands.

```sh
.venv/bin/python -B -m host.review --out test-results/delivery
npm run delivery -- --replay
node tests/host-review.mjs test-results/delivery
npm run bundle
node tests/gallery-replay.mjs test-results/delivery
```

## Reasoning while the clock runs

[Milestone 5C](docs/milestone-5c.md) uses the same offscreen rooms and [subscription setup](#rehearse-without-a-subscription). The [scheduler](src/agent/scheduler.ts) keeps sampling while one decision is outstanding. A [local attention filter](src/perception/watch.ts) compares visible surfaces across camera movements. The actor can continue her activity, choose how closely to watch and set a time to reconsider. The simulator checks the actor’s life and activity before using any reply.

Run the following checks offline. The last command rehearses 53 trials with a fixed five-second delay and writes a local summary. It needs no model credentials or earlier studies.

```sh
npm test
npm run test:perception
npm run test:experiments
npm run test:continuous
npm run test:host -- --full
npm run continuous
```

Run `npm run continuous:phases` to vary the guide’s timing across a full four-second cycle. These 68 optional offline trials compare four and five images per scene with a fixed observer and delay. Rebuilding the review with `phases.json` present adds **Shifted cues**.

With the original milestone 4 records available, replay their actions at the recorded successful decision latencies. Each command first rechecks the paused inputs and outcomes. It then repeats the commands at one-sixteenth speed and normal speed. The two resulting files add a **Recorded delays** comparison to the review.

```sh
npm run continuous:recorded
npm run continuous:recorded -- --source test-results/autonomy/field-guide --out test-results/continuous/recorded-guide.json
```

**The live command uses subscription quota.** Run `npm run continuous -- --live` to rehearse, check both known images and run the moving-clock study. The default limit of 160 attempts includes probes and retries. Use `--out test-results/another-continuous` for a new study. A restart in the same directory checks the request digests and reuses the saved answers and measured waits. The [host clock](host/attention.py) sends elapsed ticks during inference. The worker never receives credentials.

Open `test-results/continuous/review.html`. Choose **Attention**, **Speeds**, **Interruptions** or **Moved targets** and select a result. The bars jump to each decision. Red marks a discarded reply. Under each step, inspect its private inputs, timing, movement and any earlier action that reached contact during the wait. **Switch to match** compares schedules, speeds or contact phases. Use **Gallery recording** to inspect the wider room in the [standalone viewer](#review-the-simulation).

Verify the saved run without inference. The arm comparison re-renders supplied views at the recorded poses, reverses the guide’s point and counts changed pixels. Rebuilding the review adds these counts. All raw records and views remain local under `test-results/`.

```sh
npm run continuous -- --replay
node tests/attention-evidence.mjs test-results/continuous
.venv/bin/python -B -m host.review --out test-results/continuous
node tests/host-review.mjs test-results/continuous
npm run bundle
node tests/gallery-replay.mjs test-results/continuous
```

## A continuous private life

The [character study](docs/milestone-6.md) uses the same 60 Hz world and private cameras across the walk, two gates, hearing, handling, errands and delayed recall. One turn may include private reads before a single final decision. Movement continues throughout. The earlier study commands retain their original experimental policies.

### Run without a subscription

Use a fresh output directory for the revised scheduler. If you already have the original controls, keep them for replay. For a separate run, append `--out test-results/court/v2` to the court, scale, timing and replay commands below (after `--` for npm), and pass that same path to the review and gallery checks.

New spoken errands allow turns to open for 30 simulated seconds from the first dispatch. The independent 24-turn ceiling protects against runaway requests. Change either with `npm run court -- --out test-results/court/long --delivery-seconds 45 --delivery-turns 40`. A pending reply and already issued movement can finish after the window. The study-wide attempt limit still applies. Resume with the same settings. Old trials replay with their original six turns, scheduling and evidence format.

Use the [host setup](#rehearse-without-a-subscription) first. The similarity index needs the four [additional packages](host/recall-requirements.txt) and one pinned CLIP snapshot in the local Hugging Face cache. Skip the download if already cached. Indexing runs locally on CPU with Hub access disabled. The decision model is separate.

```sh
uv pip install --python .venv/bin/python -r host/recall-requirements.txt
.venv/bin/hf download openai/clip-vit-base-patch32 --revision 3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268 config.json merges.txt preprocessor_config.json pytorch_model.bin special_tokens_map.json tokenizer.json tokenizer_config.json vocab.json
npm test
npm run test:court
npm run court
npm run court:scale
npm run court:timing
npm run court -- --replay
node tests/attention-evidence.mjs test-results/court/controls
node tests/court-review.mjs
npm run bundle
node tests/gallery-replay.mjs test-results/court/controls
```

Open `test-results/court/controls/review.html`. Choose **Walk stop** and **Walk late** to compare movement during multiple calls. Try **Box visible red** and **Box silk red**. **Inspect any private frame** opens even a view that was never attached. Select a call to see its inputs, earlier sources, attempted aim, notes and receipts. Compare these with the separate world audit. **Gallery recording** opens through **Open** in the standalone viewer. The gallery includes selected views and other people's evidence. The character's full private stream lives in its own database.

The 50 controls use fixed commands and waits. The scale check samples a repeated sequence over 21 days at one image and one utterance per minute. It measures storage, indexing, search, compression and delivery under a two-image limit. See `scale.json` for the measurements. Local replay compares the complete requests, original samples, outputs, ownership and gallery tapes. Replay uses saved similarity rankings and needs neither the encoder nor a subscription. To recheck the index itself, rerun the controls.

The timing check shifts the guide’s cues through the same offsets as 5C and writes `timing.json`. Compare the first four turns with all five in each of 17 stationary trials. The hand comparison writes `visibility.json` with changed pixels for supplied views of a point. The [results](docs/milestone-6.md#results-and-limits) distinguish delivered evidence from recognition.

### Run the hosted study

**Only the live command uses subscription quota.** It sends the simulated private inputs, including images, speech, personal context, notes and recalled evidence, through the [local Pi wrapper](host/model.py). Run `npm run test:perception` first for the known-image checks.

```sh
npm run court -- --live --out test-results/court/live-v2 --limit 180
```

The host repeats the controls under the selected directory, checks both known images and counts all attempts including probes, failures and retries. The default ceiling is 160 attempts. The review run resumed at 160 with a ceiling of 180 and finished at 167. Use the same command and directory to resume. A previously accepted call requires a matching request digest and recorded delay. A pending dispatch remains reserved. A new directory starts a separate ledger. Keep the entire study local under the ignored `test-results/` directory. The ledger, frames, archives and review can occupy several gigabytes.

Verify completed trials without subscription calls. The commands below use the original hosted recording. Substitute `live-v2` for a new run. Replay first to restore any pruned private copies.

```sh
npm run court -- --replay --out test-results/court/live
.venv/bin/python -B -m host.court_review --out test-results/court/live
npm run court:timing -- --extend test-results/court/live
node tests/attention-evidence.mjs test-results/court/live
node tests/court-review.mjs test-results/court/live
node tests/gallery-replay.mjs test-results/court/live
```

### Clean up after a court experiment

After finishing the checks, run `npm run court -- --replay --out test-results/court/live --prune-private` (substitute the actual study directory). This automatically removes only the completed trials’ private SQLite copies after offline replay, signature verification and review export. The ledger, archives, HTML and review frames stay available. The nested controls are a separate study. Repeat there if desired. Regular replay restores missing copies from the recorded decisions and waits after checking the original signatures. Restore them before running standalone review export or scaling. Keep the ledger and archives for replay. Never apply this cleanup to a character’s ongoing save.

## Original art study

[Standalone rehearsal](output/protagonist/The-Crimson-Sachet.html) · [28-second film](output/protagonist/Through-the-Moon-Gate.mp4) · [Portrait](output/protagonist/Portrait.png) · [References](references/README.md)

The saved first study follows a consort through the moon gate and shows her taking the red sachet from a peg. The [study controller](src/study/actor.ts) and [marks](src/study/plan.ts) support the original rig checks and clip export. The live gallery uses the shared world. `npm run bake` rewrites the portable clips. `npm run record` uses the saved rehearsal and FFmpeg to recreate the original stills and film. Both commands can overwrite tracked art exports.

## Character handoff

| File | Purpose |
| --- | --- |
| [consort.blend](character/consort.blend) | Editable Blender 5.2.5 master with packed maps, rig, custom expression and grip controls, lights and camera |
| [Character guide](character/README.md) | Rebuild instructions, control names, study selections and fit limitations |
| [Turnaround](character/views/Turnaround.jpg) and [portrait](character/views/Portrait.jpg) | Studio views of the model from Blender |
| [consort.glb](public/models/consort.glb) | Neutral skin for live posing. One 51-joint skeleton, nine mesh primitives, 85,632 triangles and three embedded maps |
| [Consort-animated.glb](output/protagonist/Consort-animated.glb) | Portable version with eight reusable, in-place clips. All clips were opened again in Blender and sampled in Three.js. |
| [Frame timing](output/protagonist/performance.json) | Original art study timings. See the benchmark above for the current world. |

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

The portable file contains the consort. The sachet is a separate world object. In either exchange, switch its anchor between the hook and the **Grip_R** marker at 1.215 seconds, 54% of the way through the gesture. At the stand the consort faces π radians at (1.356, 1.035) on the XZ plane. The hook is at (1.600, 1.137, 0.555) in XYZ. The saved art study simulates the suspended pouch and tassel.
