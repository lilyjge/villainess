# Milestone 7 · Embodiment and consciousness

26 December 2026 UTC · [Plan](../PLAN.md#7-embodiment-and-consciousness) · [Milestone 6 baseline](milestone-6.md)

**Keep A and the existing senses as the default.** An early stop can save a step or prevent contact while the character thinks. It can also interrupt the very action she promised to finish. The hosted character used the extra opportunities inconsistently. The two optional senses increased input cost without changing the outcome of the three matched spatial tasks. A brief reminder helped with two returning visitors and also prompted disclosure to a different visitor. Keep each alternative available separately for experiments.

## Reproduce without inference

Use the [Python and Chromium setup](../README.md#rehearse-without-a-subscription) from the project root. The controls use recorded commands and waits. Replay uses the recorded replies and timings, including any saved local search rankings. Neither requires a login.

```sh
npm test
.venv/bin/python -B -m unittest discover -s tests
npm run test:court
npm run test:perception
node tests/embodiment.mjs
.venv/bin/python -B -m host.embodiment
.venv/bin/python -B -m host.embodiment --replay
node tests/embodiment-review.mjs test-results/embodiment/controls
npm run bundle
node tests/gallery-replay.mjs test-results/embodiment/controls
```

Open `test-results/embodiment/controls/review.html`. Choose a trial, then a call. Switching rows in the comparison table keeps the call number where possible. The private input and response are separate from physical decisions and effects. Each attached image links to the original PNG by digest. **Private history** also includes exposures outside the request. Open a **Gallery recording** in `dist/Palace.html` to seek the wider scene. Other witnesses and world state belong to the gallery alone.

1. Start with `walk-long-A-basic` and switch to B and C. Compare the background read, stop, later inspection and time of speech.
2. Compare `before-grasp-long-A-basic` with C, then `after-grasp-long-C-basic`. Check the actual transfer ticks. Inspect `command-twice` and `command-timeout` for effects that survive a later stop or lost reply.
3. In `weight-0-left-space` select the last call and turn on eye distances. Switch sides and then repeat with `weight-1-left-space`. The second picture changes only in the open. Compare the thin paper in `screen-0-left-space`. In `revisit-space` the final call recovers an old view without making it an action target.
4. Compare `lookup-search` and `lookup-miss` with `visit-return-alone`. A search can fail even when the original exists. Use the hosted visits below to judge whether the character chooses to look.

### Replay the local hosted study

These commands require the saved ledger and archives, which stay out of Git. The first replays the 28 complete trials and recreates `live/review.html`. The second verifies the unfinished recording through its last available reply and builds `live/matched-3/review.html` from the first three complete turns of each errand. It runs the already issued movements to rest in a separate archive. It leaves the longer trials intact. Set `--turns N` to request a shorter window. The upper bound is the fewest completed turns among the six.

```sh
.venv/bin/python -B -m host.embodiment --replay --out test-results/embodiment/live
.venv/bin/python -B -m host.embodiment.window
node tests/embodiment-review.mjs test-results/embodiment/live
node tests/embodiment-review.mjs test-results/embodiment/live/matched-3
node tests/gallery-replay.mjs test-results/embodiment/live test-results/embodiment/live/matched-3
```

To rebuild a complete study's HTML without rendering, run `.venv/bin/python -B -m host.embodiment.review test-results/embodiment/live`. Each directory contains `summary.json` with measurements and `timeline.json` with private inputs, calls and world outcomes. Keep the whole directory local. Exact replay requires the same renderer and software.

**The authorized 144 attempts are spent.** Only a separately budgeted run should use `.venv/bin/python -B -m host.embodiment --live --limit 144`. Stagger it with other hosted studies. Use the [local wrapper and recall setup](../README.md#a-continuous-private-life). The runner builds or verifies sibling `controls/`, checks both known images and reserves every attempt in the ledger before dispatch. The limit is cumulative in that directory, including probes, failures and retries. A cap stops the run with a nonzero exit. Completed trials, accepted calls and receipts survive. A fresh `--out` starts a separate ledger.

## What varies

The [single-observer worker](../src/embodiment/study.ts) uses the existing sensors, scheduler, pending requests, controller and world. Other people follow recorded commands. All motion, sensory samples and decisions share one 60 Hz clock. A fresh look waits for the next exposure. The [browser check](../tests/embodiment.mjs) compares opening, refresh, resolution, private samples, counts and gallery archives byte for byte against the ordinary runner on a walk, a delivery and two gates.

| [Timing option](../host/embodiment/mind.py) | What the actor can do | What survives |
| --- | --- | --- |
| A · Final response | Read up to four times and finish once, optionally moving, speaking or writing. | The milestone 6 contract and private history. |
| B · Act and end | Send a body command alone instead of finishing normally. | The attempt enters history. A new turn can open at the next exposure if budget remains. Private reads start over. |
| C · Act and continue | Send up to two early body commands in a turn. Finish normally after either. | The opening time, private reads, remaining read budget and earlier attempts stay in context. Each command gets a fresh physical decision and the next view replaces the action target. |

All modes use the same body vocabulary and validation. An early command carries no speech or note. [The host](../host/embodiment/session.py) records attempts separately from simulator effects, with actor, decision, tick and call order outside the private request. The character must use her senses to discover success. A later timeout preserves earlier contact. An obsolete stop cannot cancel a different activity.

The [optional senses](../src/embodiment/feedback.ts) each start from the same basic input. They can be tested independently of timing.

- **Body** adds head, chest and hand positions relative to the feet, grip state and span, shoulder reach, average velocity since the preceding view and movement progress. A walk gives distance to its intended endpoint. Route details remain private to the controller.
- **Space** samples the first visible surface on a fixed 7 × 7 grid, from ⅛ to ⅞ of each image dimension. Each valid sample gives eye distance and body-relative left, height and forward offsets rounded to 5 cm. Grids belong to the original frame and tick. There is no object identifier, hidden position lookup or cross-frame tracking. Only the latest target can guide an aim.

## What fixed commands established

The [123 controls](../host/embodiment/cases.py) used 599 scripted attempts and 1,226 image attachments. The initial 108 ran before the hosted study. Fifteen additional controls tested a thicker moving object and the recovery of a dated view. The [audit](../host/embodiment/audit.py) checks the actual request digests, private stream, timings, command order and physical effects. It also compares evidence across A, B and C through the choice between acting and recalling, removing only the early-command allowance. With commands fixed, removing the extra sense restores the basic packet and the underlying history matches.

**Corridor.** The voice arrives at tick 25, the fresh view at 30. After reading a background section, A inspects an earlier picture before stopping. B and C stop first. The script repeats the background read on B's new turn. That extra read is a choice of this control. The picture lookup takes 100 or 1,700 ms.

| Mode | Short recall · cancellation tick and distance after voice | Long recall | Calls / images |
| --- | --- | --- | --- |
| A | 48 · 0.406 m | Obsolete at 144 · 1.237 m | 4 / 8 |
| B | 42 · 0.300 m | 42 · 0.300 m | 6 / 15 |
| C | 42 · 0.300 m | 42 · 0.300 m | 5 / 12 |

**Two desks.** The caller speaks before or after grasp or release. The picture lookup takes 100 or 500 ms. With the longer wait, a call at tick 50 lets A grasp at 83 and stop at 92 holding the parcel. B and C stop at 62 and must reach again. When the caller speaks at 196, A releases at 229 and stops at 242. B and C stop at 212 and release later. After contact all three preserve the transfer. Stopping sooner can delay the greeting. In the long before-grasp case the greeting finished at 356 for A, 376 for B and 366 for C.

All 36 errands finished with one grasp, one delivery, one completed bow followed by one left point, and the same notebook sequence of active, paused, paused, active and complete. In all 18 walks and 36 errands the relevant words reached a call and the actor spoke once. In the two-command probe a reach at 0 transferred the item at 73. Stopping at 76 left it in hand. Losing the next reply also preserved that one transfer.

**Privacy and physical limits.** In the [two gates](two-gates.html), changing the visible hand changed only the supplied view at tick 40 and two depth samples. A neighbour moving a weight left or right changed only the supplied view at 440 and two depth samples. The thin paper changed pixels but no rounded grid cell. Closing the screen before each move or hiding the gesture made the whole paired input identical, including pictures, optional feedback, speech, targets and call timing. The private history and feedback digests matched too. The recorded gate walker always took the left passage, so these controls measure what she could see. The hosted runs below test her choice.

After refreshing, an attempt to use the old frame was rejected. While the old frame was still the current aim, the same point missed after the item moved or hit the closed barrier. Both paper and weight escaped a late reach. A stationary paper was within a 68 cm reach and beyond a 25 cm reach. The old-view test recovered the tick 0 grid after 90 simulated days, with only the current frame eligible for aiming. These are exposure snapshots. Unselected feedback lives in the experiment session and is reconstructed on replay. It is outside the ordinary character database.

## What the hosted character did

One run per condition with `gpt-6.3-astra`. All 144 attempts are accounted for, including two known-image checks and three validation retries. There were 260 attempted image attachments, 448,477 reported tokens and 515.04 seconds summed across attempt receipts. This includes the seven calls in the unfinished trial. Request waits vary between conditions. The clock ran at 1/16 speed during inference except for the moving-target tests at normal speed. The small samples describe choices and failure modes. They cannot establish a reliable advantage.

### Reaction to the voice

Each walk allowed two turns. Distance starts at the voice at tick 25 and ends at the first cancellation from a call that included those words, or at rest. Replacing a movement counts as cancellation. The measure cannot establish why the actor changed her movement.

| Senses | Mode | Informed cancellation | Distance | Calls / images | Tokens |
| --- | --- | --- | --- | --- | --- |
| Basic | A | 61 | 0.636 m | 4 / 7 | 10,792 |
| Basic | B | None | 5.697 m | 2 / 3 | 5,331 |
| Basic | C | 43 | 0.318 m | 2 / 3 | 5,536 |
| Body | A | 63 | 0.671 m | 4 / 7 | 11,259 |
| Body | B | 59 | 0.601 m | 3 / 5 | 8,653 |
| Body | C | 61 | 0.636 m | 2 / 5 | 8,789 |

Basic B spent both turns issuing new walks at ticks 18 and 28. Both requests opened before the voice. Her private record contained the words but no call received them. Basic C used no early command on this walk. A shorter distance here cannot be credited to early stopping. Body C needed one retry.

### Delivery and the second promise

The caller interrupted before the first grasp. Each errand allowed twelve turns. A turn opening at or beyond tick 1,800 would have been the last. Five reached twelve turns. No errand missed the caller's words or repeated a spoken line. The table gives actual transfer ticks. A successful greeting requires a finished bow and then a finished left point.

| Senses | Mode | Grasp / release | Greeting | Calls / images | Tokens |
| --- | --- | --- | --- | --- | --- |
| Basic | A | 111 / 216 | Complete at 636 | 17 / 35 | 58,195 |
| Basic | B | 109 / 202 | Bow at 495, no point | 16 / 32 | 53,968 |
| Basic | C | 112 / 225 | Cancelled bow, point at 524 | 24 / 58 | 86,439 |
| Body | A | 109 / 270 | Complete at 723 | 15 / 28 | 49,561 |
| Body | B | 109 / 269 | Complete at 682 | 15 / 28 | 51,994 |

B placed early at 129. C reached early at 39, then stopped at 441 during a bow begun at 328. She marked the greeting complete at 489, before the point finished. The body B run used no early command. Both A runs completed the two promises. This supports retaining A while continuing to test whether C's retained reads justify the extra calls.

**Equal window.** The cap arrived after a background read in the fourth turn of body C. There is no full greeting result for that condition. In `matched-3`, all six runs delivered once when their first three turns were replayed and the last motion allowed to finish. All had a record of the second request. Body C issued a reach at 36 and a placement at 189, with transfers at 109 and 262. No greeting had finished in these short windows.

| First three turns | A calls / tokens | B calls / tokens | C calls / tokens |
| --- | --- | --- | --- |
| Basic | 5 / 18,212 | 4 / 12,064 | 8 / 28,280 |
| Body | 4 / 11,843 | 4 / 12,537 | 6 / 19,645 |

These 33 attempts include two retries and are a subset of the 144. Settling a motion can change the end of the shorter replay. The three-turn comparison controls the number of conscious turns, while elapsed time and calls may differ.

### Reaching and navigation

All three inputs led to a grasp of the paper, a crossing through the indicated left gate and a miss after another person moved the target. In the one-call late trials the warning arrived during inference and never entered a request.

| Task | Basic tokens | Body tokens | Space tokens |
| --- | --- | --- | --- |
| Reach | 2,372 | 2,470 | 2,844 |
| Gate | 2,850 | 2,949 | 4,299 |
| Late | 2,385 | 2,477 | 2,854 |

Body cues were relatively inexpensive, but they need more cases where physical limits change a decision. The three-frame gate grid added 1,449 tokens. Keep space optional and test more selective sampling before making every image carry it.

### Remembering to look

Two earlier local encounters supplied first-person views and speech one second apart. The new encounter came 90 simulated days later with no request to remember. The intervening months are a gap. The visitors use the same stand-in, so this tests recognition from speech. The comparison holds recent context, tools and read limits fixed.

With agent-led recall she read her training in all four cases and never searched her history. She asked for details and even welcomed a different visitor back. The positive control could find and inspect the old testimony. The negative search returned nothing. That separates a failure to initiate a lookup from a failed lookup.

The opt-in reminder scores up to 512 of her own hearings older than a minute. It selects one dated preview sharing the most distinct words of four or more letters with recent dialogue, requiring at least two. It asserts no identity. The preview itself can contain the answer. The following searches found previews of the original hearing in all three cued cases. None opened the full original.

| Encounter | With reminder enabled | Calls without / with | Wait in seconds without / with | Tokens without / with |
| --- | --- | --- | --- | --- |
| Lin, Willow Mill | Asked about the south hall | 2 / 3 | 6.78 / 9.24 | 4,979 / 7,963 |
| Qiu, Copper Ridge | Asked about the west steps | 2 / 3 | 7.68 / 8.27 | 5,000 / 7,827 |
| Rui, same mill | Distinguished Lin from Rui, disclosed Lin's delivery arrangement | 2 / 3 | 6.43 / 11.45 | 4,978 / 7,967 |
| Rui, unrelated business | No reminder, asked about the letter | 2 / 2 | 6.41 / 6.23 | 4,986 / 4,972 |

Wait includes the private reads. The reminder warranted further study because both return visits led to appropriate confirmation questions. It also surfaced information about another person. Test common phrases, unrelated bystanders, ambiguous names and longer histories before broadening it. The overlap rule alone offers no assurance that repeating a fact is appropriate.
