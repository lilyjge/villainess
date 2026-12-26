# A living palace

Build a persistent 3D world where people can notice each other, pursue their own business and improvise together. A visitor can watch anyone from anywhere without affecting them. The first proof is an ordinary day at court. *The Crimson Sachet* is one optional story to run in that world.

**Long-term goal.** Give a character the freedom to attempt anything a person in her circumstances could try in real life. Success depends on her body, skills, tools, time, physical surroundings and other people’s choices. The pilot starts with a few versatile capabilities and tests how far they carry across situations.

**Playable demonstration.** [Launch the court](README.md#watch-the-court) for an ordinary day or an editable Qing household. The integration branch is `codex/milestone-9`. The study branches are independently recoverable at `253a711` (7) and `35fb992` (8), with `main` at `41b07f1` when integration began. Regression and the optional story are deferred. Follow the [motion check](docs/physics.md#watch-the-control-check) to see a loose object fall, hit stone and move again on foot contact. **M** monitors footsteps and impacts at the selected resident’s ears. The bodies use driven joints and collision proxies. A [visually triggered lean](docs/cognition.md#seeing-an-approach) changes the position of the physical head. Balance and falls remain open.

**Earlier evidence.** Milestones 1–4 and 5A–5C are complete. The [gallery](README.md) and [headless checks](tests/perception.mjs) use the same physical world and private evidence. The [milestone 4 results](docs/milestone-4.md) cover 62 real-model trials and a separate ten-trial comparison. [5A](docs/milestone-5a.md) tested working memory. [5B](docs/milestone-5b.md) verified a one-time spoken request and interrupted work on a paused clock before [5C](docs/milestone-5c.md) repeated the interruptions during live inference. [Milestone 6](docs/milestone-6.md#results-and-limits) includes the consolidation originally discussed as 5D. Its implementation and matched trials are complete. The Codex Pages linked below are background references.

| Milestone | Evidence of success |
| --- | --- |
| 1 · Complete | A rigged consort walks through the gallery and takes a pouch. |
| 2 · Complete | Two bodies can act at once, interrupt a reach and compete for one object without a story or model calls. |
| 3 · Complete | Private images, hearing, touch and body state feed a local attention filter. The hidden variants tested produce identical inputs. |
| 4 · Complete | One autonomous character interprets private evidence and acts through her own body. |
| 5A–5C · Complete | She maintains an intention and responds to interruptions while the world keeps moving. |
| [6 · Complete](docs/milestone-6.md#results-and-limits) | One character uses the same architecture across experiments, recalls earlier experiences and pursues intentions while acting. |
| [7 · Study recorded](#7-embodiment-and-consciousness) | Matched trials show how body feedback and command timing affect one character’s actions. |
| [8 · Study recorded](#8-multiple-autonomous-characters) | Characters act together on a shared clock while keeping their evidence, intentions and memories private. |
| [9 · Playable prototype](docs/day.md) | Five private viewpoints, shared clock, editable goals and recorded palace life. Figures reuse one rig. |
| 10 · Deferred | The optional conspiracy supports first-life wins, regression, saves and replay. |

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

Give the character control over goals, gaze, stance, hands and tools. Let a motion controller coordinate joints and retain the simulator's authority over contact. [SayCan](https://arxiv.org/abs/2204.01691) is a precedent for separating a planner's preferences from what a skill can actually execute. Start with the smallest physical detail that changes a meaningful choice.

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

Use separate Codex sessions and Git worktrees for `codex/milestone-7` and `codex/milestone-8`. Start both from the same local `main` commit containing this plan. Use the milestone 6 implementation as the control in both studies. Each milestone can reach review independently.

**One clock.** A mind requests fresh observations and submits commands for its own body. The simulation advances time, samples each actor’s senses and resolves commands against the world at arrival. Two overlapping requests lasting the same second advance the world by one scaled second in total. A fresh look waits for that actor’s next exposure while everyone else keeps moving. Record actor, decision, tick and ordering for replay. Keep routing identifiers private to the simulator.

| Owner | Scope and files |
| --- | --- |
| 7 · Individual mind | Own [the turn interface](host/mind.py), optional body feedback, recall experiments and single-character trials. Keep alternative command timing behind explicit experiment options. Exercise early commands with a scripted clock if needed. |
| 8 · Coordination | Own [the continuous runner](src/agent/continuous.ts), [clock and session orchestration](host/character.py) and [scheduling](src/agent/scheduler.ts). Route private observations, pending requests and results per actor. Run social trials with the milestone 6 turn interface by default. |

**Shared changes.** Keep one editor per source file. Agree on the message shape and owner before changing a shared interface, including command validation, perception or replay. Put new trials and tests in separate files per milestone. Update only your milestone’s section here.

**Experiments and integration.** Run recorded controls independently with separate output directories. Stagger hosted studies across sessions to avoid distorting latency and share a single request budget. Preserve simultaneous requests *within* milestone 8 trials. Review and merge each milestone separately. Before merging the second, test the combined changes against the milestone 6 controls and both new suites. Check that overlapping decisions advance time once, private evidence stays isolated and replay reproduces command order and physical effects.

## 7. Embodiment and consciousness

**Ready for review · 26 December 2026 UTC.** [The study](docs/milestone-7.md) keeps the milestone 6 turn and senses as the default. The 123 controls showed that stopping before a long memory search can prevent a grasp or release. In all six hosted errands the actor delivered once when we replayed three turns and let her last movement finish. She completed the greeting in three of the five longer recordings. In one she stopped mid-bow and marked the greeting complete. Dated reminders helped with both returning visitors but also led her to share a previous visitor's delivery instructions with someone else.

**Reproduce.** After [setup](README.md#rehearse-without-a-subscription), run `node tests/embodiment.mjs`, `.venv/bin/python -B -m host.embodiment` and `.venv/bin/python -B -m host.embodiment --replay`. Open `test-results/embodiment/controls/review.html`. Compare **walk-long-A-basic** with B and C, then the visible and hidden weight in **weight-0-left-space** and **weight-1-left-space**. The [hosted replay](docs/milestone-7.md#replay-the-local-hosted-study) needs no new calls. The 144-attempt limit covered 28 complete trials and part of the last body C errand. Its full greeting remains unobserved. Test more examples before generalizing from one run per condition or enabling the optional inputs by default.

How should one character sense and control her body while she thinks? Use the milestone 6 character as the baseline. Keep other actors’ behavior scripted so each comparison changes one thing at a time.

**When can she act?** Compare milestone 6’s option A (private reads, one final response) with option B (an early command ends the turn) and option C (commands during deliberation). Use the same corridor walk and spoken errand. Vary the timing of contact and the length of recall. Compare reaction distance, missed cues, repeated effects, continuity of intentions and cost. Hold body feedback fixed first, then test how richer awareness changes the result.

**When does she remember to search?** If the [unprompted recognition checks](docs/milestone-6.md#what-would-change-our-minds) expose a problem, compare automatic reminders with agent-led recall. Separate failing to initiate a search from failing to retrieve useful evidence.

Keep the milestone 6 mind interface usable with the existing senses. Compare two optional additions independently before expanding the action vocabulary.

- **Level 1, proprioception.** Try posture, hand position relative to the body, grip, velocity, reach and movement progress. Let the motor controller coordinate joints and handle contact.
- **Level 2, perceived space.** Try distance to a visible surface, depth and remembered spatial relationships with their original observation times. Test reaching and navigation with and without this information. Move a target after observation and repeat behind an occluder. Check that remembered position never becomes live tracking.

Exclude privileged queries about concealed objects, exact hidden locations, other minds or simulator identities.

**Review.** Replay the same trials with each change enabled and disabled. Compare physical outcomes, response times, privacy and cost against milestone 6. Decide separately which changes to keep. A finding that the existing interface works best is a valid outcome.

## 8. Multiple autonomous characters

**Ready for review on `codex/milestone-8`.** Two or three people use the [milestone 6 turn](host/mind.py) independently. The [host clock](host/shared.py) and [world runner](src/agent/shared.ts) advance once through overlapping calls. Each person has their own attention, camera, history, evidence references and notebook. The [study and review guide](docs/milestone-8.md) separates what reached a person from their interpretation, response and physical result.

**Check offline.** Run `npm run social`, `npm run social -- --replay`, `npm run bundle` and `npm run test:social`. Open `test-results/social/controls/review.html`. Start at **Together**, where two one-second decisions both finish at tick 60. All 21 recorded controls matched a fresh run. With the saved live directory, use `npm run social -- --replay --out test-results/social/live` and `npm run test:social -- test-results/social/live`.

**Findings and limits.** The visitor read both visible points and crossed one gate. The guests started their own greetings before receiving a view of a bow. The live recipient declined a gift and the giver withdrew. In the willing exchange the hands missed, while two recorded objects changed hands exactly once. The clerk distinguished a promise from a retelling and received neither through a closed acoustic path. The 144-attempt budget covered 13 complete live encounters and the opening of the last one. The false account was tested with recorded speech and an unchanged witness replay. Whether the steward would choose to mislead remains open. The study branch preserves this comparison.

How do independent minds interact when they share a world but have different evidence? Milestone 8 can use the milestone 6 interface regardless of which experiments succeed in milestone 7. Give each character a private history, notebook and attention schedule. Keep the shared world moving while their decisions overlap.

Start with two simultaneous requests using different private evidence. Repeat the two-gate and bow trials with an autonomous partner. For the bow, score visible motion, interpretation and response separately. [Mind the Motions](https://arxiv.org/abs/2511.15887) reports both missed cues and overinterpretation. Allow uncertainty when several motives fit.

**Review.** Try a handoff, a refusal and a misleading account. Let each person choose how to respond. A promise changes the participants’ expectations. Compare a third person who overhears it, one who hears a later account and one who hears neither. Replay the encounter without model calls. Trace each person’s knowledge back to their own observations or testimony. Change a cue hidden from one witness and verify that their input stays identical until an observable consequence reaches them.

**Further reading.** [Ella](https://arxiv.org/html/2506.24019) builds individual memories from sensor data. [ALIVE-World](https://arxiv.org/html/2611.20956v1) combines images with dialogue and spatial context. [ENCOUNTER](https://arxiv.org/html/2612.21536) samples gestures over time. [AgentViSS](https://arxiv.org/html/2606.15152v2) and [VS-Bench](https://arxiv.org/html/2506.02387) motivate comparing what each input reveals. [SimWorld](https://arxiv.org/html/2512.01078) and [AI2-THOR](https://ai2thor.allenai.org/ithor/documentation/objects/object-types/) illustrate reusable actions and object properties.

## 9. Demonstrate an ordinary day at court and improve visual quality

**Implemented on the integration branch.** Reuse the separate histories, concurrent clock and latest eligible picture from [8](docs/milestone-8.md). Keep the single final response after reads from [7](docs/milestone-7.md). A response may now combine two or three physical requests. Each part runs against the current world and the person can stop midway. Earlier commands during a search and unrestricted verbal reminders produced mixed results. The [new controller](docs/cognition.md) tests more selective recall, provenance, interpretations, gestures and visual feedback. New agents can try a point, slide a load, hold something out, move a screen, sit and watch a moving patch. Only physical contacts change possession. The [writing test](docs/settings.md#writing-and-carrying-information) lets one person leave a mark and another respond using only their own image.

**Attribution.** Use **Inspect** to distinguish a [scripted example, local rules and a model decision](docs/cognition.md#who-chooses-an-action). Run `node --test tests/origin.test.ts`. A local route can continue with an entirely different prose goal. Goal interpretation belongs to a model role.

**Evidence.** In a recorded five-person day the attendant took and later released a fan onto the chamber desk. A separate Chinese-language run covered 90 seconds of decisions, 33 spoken lines and one grasp. [Measured costs and limitations](docs/day.md) include a failed delivery, repeats and latency. These sessions precede several controls added later. Run `npm test`, `npm run test:day` and `npm run test:cognition` with the local dependencies, then `npm run day:launch`. Select a person, press **2** to follow them or **F** to look through their eyes. Press **I** to inspect the actual decision picture. The [workroom](tests/fixtures/workroom.json) exercises the same perception and physical controls away from the palace.

**Demonstrations.** [Show a resident](docs/day.md#demonstrate-a-short-activity) an activity through their own eyes and save it to the local cast. They try the movements at the start of a fresh preview. `node tests/day-lesson.mjs` checks moving a load, interrupting the walk, writing and pointing in another layout, including two views with the difference hidden. Similar surfaces can fool this local controller. It does not interpret a written goal.

**Movement.** The [locomotion checks](docs/cognition.md#walking-in-company) cover shared doorways, yielding, stance, footstep timing, shoe and hem clearance, and unproductive detours. In new sessions, [physical effort](docs/cognition.md#feeling-physical-effort) changes breathing and comfortable pace. A resident can feel each arm tire independently and decide how to respond. A [low reach](docs/settings.md#reaching-down) shifts the hips and camera, clears the sleeves and lets a person move a load between a low support and the floor. Run `.venv/bin/python -B -m tests.low_replay` for the visible and screened controls. Replay preserves the original gait of earlier recordings. Use `node tests/day-footing.mjs 300` on the current rig and `node tests/day-walks.mjs 35 140 --bench` on the extended floor.

A [standing reach](docs/settings.md#reaching-across-a-surface) can involve a weight shift, a forward lean and a raised wrist. The palm turns toward the surface and the cuff lifts with the wrist. Run `node tests/day-lean.mjs` for close and far transfers and `node tests/day-sleeves.mjs --full --compare` for 270 off-centre reaches including misses. A [step toward an object](docs/cognition.md#making-room-to-reach) uses only the resident’s own picture to leave room beside a surface. Run `node tests/day-stance.mjs` to check the approach, hand contact and a new obstruction after the picture was taken.

A [single visually guided reach](docs/cognition.md#correcting-a-reach-in-flight) can follow a moving patch through a delayed answer and arm extension. Run `node tests/day-correction.mjs --full` for sliding objects, offers and occluded controls. A grip can still miss a rapidly moving or concealed surface.

The [self-motion check](docs/cognition.md#what-changes-when-i-move) uses two actual eye exposures to distinguish travel from an independently moving patch. Run `node tests/day-motion.mjs` and `.venv/bin/python -B -m tests.travel_replay`. A [passing glance](docs/cognition.md#looking-at-someone-on-the-way-past) can follow two private sightings. Run `node tests/day-glances.mjs` to check a moving or seated person, an explicit look and a hidden control.

The [lattice panels](docs/settings.md#moving-a-screen-on-a-rail) use the measured leaves and pulls. Run `node tests/day-joinery.mjs`, `node tests/day-door.mjs` and `node tests/day-screens.mjs` to check bounds, hidden views and contact in a different layout.

**Carrying.** Inertia can make a piece [slide across the support or tip over](docs/physics.md#slipping-and-tipping). Compare two cylinders with `node tests/day-stability.mjs`. A person can carry, set down and offer a [loaded surface](docs/settings.md#movable-supports) using the same contact rules on different objects. A recipient can choose an exposed piece. Run `node --test tests/cargo.test.ts` and `node tests/day-cargo.mjs`. Stacks stay level through turns. A person can also [change hands](docs/cognition.md#changing-hands) with a load, with the same rule for one item or a stack. Run `node --test tests/change.test.ts` and `node tests/day-change.mjs`. The [second hand](docs/settings.md#using-the-other-hand) works in the player controls and in single or grouped agent requests. Run `.venv/bin/python -B -m tests.change_replay` to check body feedback, a missed attempt and a second witness with and without a screen. Toppling and spills remain open.

**Joint attention.** New days coordinate [the eyes and head](docs/cognition.md#head-movements-and-keeping-a-steady-view) along the same sight line. Run `node tests/day-eyes.mjs` to compare camera direction, pupil movement and replay. After two visible signals a listener can [glance toward an extended hand](docs/cognition.md#following-a-visible-gesture). Run `node tests/day-gesture.mjs` and `.venv/bin/python -B -m tests.gesture_replay` with a hidden comparison. The observer can see the indicated side and still miss the intended object.

**Brief movements.** A resident can [notice a movement](docs/cognition.md#noticing-a-dip-or-a-turn) in their own earlier images without knowing its meaning. Check a nod and a shake with the same words and a concealed pair using `.venv/bin/python -B -m tests.brief_motion_replay`. Use `node tests/day-silent-look.mjs` to test an observer with no speech. Distant, occluded and side views remain difficult.

**Meeting in passing.** Only compatible [views of a face](docs/cognition.md#a-face-turned-this-way) can provide a dated estimate of which way it turned. A local walker can [pause to acknowledge someone](docs/cognition.md#acknowledging-someone-in-passing), stay if spoken to and resume the same walk. Run `node tests/day-front.mjs`, `.venv/bin/python -B -m tests.front_replay` and `node tests/day-greeting.mjs` for separate controls. Use `node tests/day-life.mjs --seconds 300 --qing` for a longer walk with real cameras. It checks clearance and replay on a second sampling clock. Camera-equipped routines now [check for a possible listener](docs/cognition.md#looking-up-before-speaking) before using a prepared remark. Run `node tests/day-remarks.mjs` for the same steps behind a screen. [Meeting again](docs/cognition.md#meeting-again) can change the response after a previous greeting or a familiar voice. Test a changed robe in view, then behind a partition, with `node tests/day-encounters.mjs`. Reciprocal interest and understanding remain open.

**Walking together.** In **Local visits** a resident can [choose company on a walk](docs/cognition.md#choosing-to-walk-together) from private views. Compare taking the same path, crossing it and moving behind a wall with `node tests/day-company.mjs`. In open space the walker can draw alongside and drop back at an opening. Repeated footsteps on one side can draw the other person's gaze. Run `node tests/day-alongside.mjs` and `node tests/day-cadence.mjs` to vary corridor width, side and sound transmission. Watch both views ten seconds into the [Together recording](docs/day.md#film-or-verify). The visible patch can belong to a stranger. A resident or local player can [follow a visible detail](docs/cognition.md#following-on-foot) for up to twelve seconds. The same skill can follow a person or a moving sample. Check turns, broken sight, a held view during a delayed decision and an identical intervening figure with `node tests/day-follow-court.mjs`, `node tests/day-follow-crossing.mjs` and `.venv/bin/python -B -m tests.follow_replay`. One of twenty palace selections still lost the track. Speech can continue independently. Reliable spontaneous use in company remains open.

The spectator uses shared limewash, stone and garden rock finishes based on [the gallery](references/palace/05-toward-the-moon-gate.png). Run `node tests/day-joinery.mjs` for matching camera paths and restoration of the private view. The private renderer retains its lighter materials.

**West rooms.** Both entrances in a new day use [reusable sliding screens](docs/settings.md#placing-a-pair-of-sliding-screens). A hand can move a leaf while the eyes follow contact. Stopping mid-slide preserves the gap for light, hearing, reach and walking. Check twelve first-person attempts with `node tests/day-screens.mjs`. Earlier recordings retain their measured geometry. Run `node --test tests/encounters.test.ts` to check rerouting after contact with a half-open door or loose object.

**Spoken replies.** A resident may [glance when called](docs/cognition.md#being-called) without knowing who was intended. Check the per-person titles and acoustic barrier with `node tests/day-address.mjs` and `.venv/bin/python -B -m tests.address_replay`. A resident can [remember continuous fragments together](docs/cognition.md#remembering-the-rest-of-a-reply) without losing their independent times or sources. Run `.venv/bin/python -B -m tests.exchange_replay` for matched English and Chinese cases. Speech can be obscured, confused or incompletely recalled. A normal reply can [wait for a pause](docs/cognition.md#waiting-for-a-pause) independently of movement. Compare delayed and interrupted speech with `.venv/bin/python -B -m tests.turntaking_replay`.

**Impact on a carried load.** A real contact can [displace a stack](docs/physics.md#external-impacts-on-a-load) while the base stays in hand. Try `node tests/day-stability.mjs test-results/day/loaded` and `.venv/bin/python -B -m tests.loaded_replay`. Grip loss and impact-driven changes of balance remain open.

**Movement in any direction.** [Keep facing the same way](docs/physics.md#moving-without-turning) with **Shift + W A S D** in local play. Braking can move a load on a support. Check the imported mesh with `node tests/day-footing.mjs 20 --steps` and a view around a screen with `.venv/bin/python -B -m tests.steps_replay`. The controller assumes a firm level floor.

**Remembering company.** [A voice can change where someone wants to go](docs/cognition.md#voices-at-familiar-places). Use **Setup → Local visits** for the optional preference. Run `.venv/bin/python -B -m tests.voices_at_stops` to compare a visible speaker, a voice through a screen and a blocked signal. The listener remembers where they were standing. This is a local influence on routine choices. Hosted decisions with this cue still need a live comparison.

**Ordinary routines.** Use **Setup → 清宫 · Qing court → Local visits** to change how long each person wants to stay at a familiar place. Interrupt a visit and release control. The [resident can return](docs/cognition.md#leaving-and-resuming-a-visit) to finish. Check `node --test tests/visits.test.ts` and `node tests/day-life.mjs --seconds 300 --qing`. Only models interpret the free-text goals. **Local conversation** accepts optional short greetings and acknowledgements for interactive routines. In `node tests/day-courtesy.mjs` two residents exchange supplied lines after seeing and hearing one another. A screen stops the exchange without preventing hearing.

**Local control.** [Take part](docs/day.md#take-part-locally) with **G** during an offline preview or from any moment in a completed recording. The local copy carries the physical state forward. The source remains available. Check contact boundaries and a partial line with `node --test tests/resume.test.ts` and `node tests/day-continue.mjs`. Each resident can start at a chosen place and use an independent fabric tint. A local player can walk, speak, gesture, handle items and save the result with the same contact checks. `node tests/day-guide.mjs` exercises the folded fan and writing in another room. In the interactive preview, a nearby listener can pause a walk to attend to an audible and visible speaker, then resume. Run `node tests/day-response.mjs` to check mirrored speakers and a disappearing view. The live spectator remains passive.

**Close traffic.** [Spacing in a tight opening](docs/cognition.md#when-there-is-little-room-to-pass) uses a motor rule for lateral and backward steps. In `node tests/day-apertures.mjs` both walkers passed in 447 of 486 encounters. There are still jams. This test does not measure independent judgment.

**Physical world.** New walkers [accelerate and brake](docs/physics.md#starting-turning-and-stopping-on-foot) on a shared ground plane. Test a cancellation mid-stride, a barrier and a change of direction with `node --test tests/walking.test.ts`. [Weight transfer and cloth](docs/physics.md#weight-shift-and-cloth-movement) respond to changes in speed and heading. Compare pressure with the animated skull on six paths using `node --test tests/inertia.test.ts`. A hard contact can still stop a controlled body instantly. [Loose objects](docs/physics.md) fall, slide, roll, turn and disturb one another with collisions audible to nearby people. A [moving surface](docs/physics.md#moving-contacts) can change a rebound or send pressure to a particular person. Check `node --test tests/rigid.test.ts tests/surfaces.test.ts` and `node tests/day-dynamics.mjs` for motion, support, contact, camera agreement and mid-flight replay. Bodies use controlled movement and collision proxies.

**Body size.** Under **Starting place, size and robe**, vary [one resident’s stature](docs/physics.md#body-size-in-a-shared-room) without resizing the room or changing the cast preset. Run `node --test tests/size.test.ts` and `.venv/bin/python -B -m tests.stature_replay` for steps, pressure, seat, board, both limb types and screen occlusion. The proportions of the single adult rig remain fixed.

**Protagonist.** The [second day revision](character/README.md#day-at-court) retains the costume, rig and hand anchors. Inspect [the imported angles](character/views/Day-turn.jpg) and compare the face and hair in natural light with `node tests/day-materials.mjs`. Check the native master and imported skin with `character/source/check.py` in Blender. Old recordings retain the earlier first-person skin for verification. The painting still has finer locks around the nape.

**Remaining scope.** The improved consort is the only new character asset. Five independently posed copies share a face and garment design. A full cast, longer autonomous studies, reliable cooperation and new capabilities for handling arbitrary objects remain open. The following goals describe the original design direction.

Give people independent duties, preferences and relationships, with room to explore, lose interest or change plans. Try arranging a private meeting and returning a borrowed fan with the same engine. Change the cast, object or setting through data. Remove all goals tied to a plot and verify that people still act. Use small test situations, with no extra full story production.

Give agents an ordinary goal without a suggested solution. Move a useful object or have a potential helper decline. Check whether the agent can adapt, ask for help or abandon the goal. Review blocked attempts to choose the next reusable capability to add.

Follow the [animation workflow](AGENTS.md#character-and-animation-workflow) for the next original character. Verify gestures and handoffs in first person and across the courtyard, including interrupted contact. Add the remaining cast for the pilot and the small chamber and hearing room where they meet. Reuse measured bays and modest architectural detail. Improve expressions, gestures, lighting and environment detail. Compare higher-resolution private views with the spectator view in sun and shade. Benchmark five distinct moving figures, sensor renders and a roaming camera together on the Mac.

## 10. Add one optional scenario and regression

In *The Crimson Sachet*, a senior consort has bribed a maid, the inspector has a tip and the protagonist knows only that a search is coming. The Empress wants order. Agents can choose whom to trust and how to act. A hearing can consider only what reaches it. A genuine first-life victory counts. Removing the scenario must leave a functioning palace.

On death restore the opening world. Discard stale replies and carry forward only the protagonist’s personal experiences. Compare a choice with and without a remembered clue. Target 4–6 minutes per lifetime at normal speed for this pilot alone.

End on victory or pause at a configurable lifetime or request limit. Start with three lives and 300 requests as adjustable estimates. Count retries and reserve available calls before dispatch. Save and continue mid-action and at death. Reopen twice to check for duplicate transfers, memories or calls. Victory on the final allowed action counts.

Show the stopping reason and cumulative usage. Allow raising limits on Continue. A fresh run starts without inherited memories.

Deliver a local launcher, a headless runner, a live Mac browser viewer and a free-camera replay of a saved run. Follow any person, inspect their memories and intentions and trace a changed choice across lives. Training and reinforcement learning remain outside the pilot.
