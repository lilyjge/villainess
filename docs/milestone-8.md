# Multiple autonomous characters

The courier and steward can hear one another at the desk. Behind a silk partition, a clerk can hear one of them, or neither. When the clerk writes down a return time, can we trace what they actually learned?

In the live recordings, the clerk cited the courier in one room, attributed the same deadline to the steward in another, and kept listening in the third. Replacing the original pledge while keeping the steward’s account fixed changed **none of the clerk’s five requests**. A claim can be well sourced and still be false.

## Review the recordings

Use the [local host setup](../README.md#rehearse-without-a-subscription) with Node 24, Playwright Chromium and the project’s Python environment. These checks use recorded decisions. No login, model client or downloaded visual substitute is needed for replay.

```sh
npm test
.venv/bin/python -B -m unittest discover -s tests
npm run social
npm run social -- --replay
npm run bundle
npm run test:social
```

Open `test-results/social/controls/review.html`. **Together** starts with two different private pictures and duties. Both people consult their own background and finish at tick 60. Check their next calls for the other person’s words and their own earlier note.

With the saved live recordings in this worktree, run the following offline checks and open `test-results/social/live/review.html`.

```sh
npm run social -- --replay --out test-results/social/live
npm run test:social -- test-results/social/controls test-results/social/live
```

- Choose **Promise · Account · Green**, then the clerk’s last bar. Open the hearing reference on the decision and the earlier plan it revises. **Compare** switches to **Neither**. The three columns under **Who heard what?** cover the entire encounter, including events after a person’s last decision.
- Choose **Bow · Clear · Lowered**. In **World record**, select a gesture frame or jump to the guest’s response. A pixel difference establishes an opportunity to see the cue. The guest’s own words and actions are separate evidence.
- In **Handoff**, check where the two people aimed, then inspect the outcome under **Speech, actions and physical effects**. **Gallery recording** saves the spectator archive for **Open** in `dist/Palace.html`. Change actors and seek past a transfer and back. Private histories include further samples that never drew attention.
- Each call has a local address of the form `#encounter/seat/call`, using zero-based positions. For example, `#promise-account-green/2/4` selects the clerk’s last live response. The middle of the page shows only the selected call’s evidence and reply. The joined audit and source browser are for the reviewer alone.

The [browser check](../tests/social-review.mjs) adds the [gesture measurements](../tests/social-visibility.mjs) and [testimony comparison](../tests/social_account.py) to the export. It opens the pages offline, follows references and checks the selected pictures against the gallery. To rebuild the page alone, run `.venv/bin/python -B -m host.social_review --out test-results/social/live`. Keep the local ledger, private databases, frames and archives together under `test-results/` and out of Git.

## One clock and separate memories

The [continuous runner](../src/agent/continuous.ts) brackets a single world step with the schedulers for every actor. The [shared runner](../src/agent/shared.ts) accepts a room and profiles. It does not know the social experiment. It stops a pulse at the first earlier attention opening or requested exposure, hands back the samples for each seat separately and keeps working bodies in motion.

[The host](../host/shared.py) runs one [milestone 6 turn](../host/mind.py) at a time **per person**. Several people may have calls outstanding. A private read can wait for a camera exposure or a memory search while someone else speaks. A search sees that person’s history through the read tick. Samples arriving during the search are buffered and added when it finishes. The next decision can still use those samples.

- Each decision, including any reads, has a seat, a local serial and an encounter-wide dispatch number. Each call records the start, measured wait, arrival, read completion and order. These identifiers never enter a model packet. Equal local frame numbers can refer to different pictures and depth projections.
- The clock stores elapsed milliseconds and carries fractional ticks across calls. A 60 Hz world at one-sixteenth speed advances 3.75 ticks per second of measured wait. The earliest completion wins, with seat order breaking exact millisecond ties. With no requests pending the host can advance directly toward the next event. Rendering cost is tracked separately.
- A decision changes only its own body. Speech, movement, contact and ownership are resolved by the existing world. History receives an accepted response once. Timeouts leave no draft, note or voluntary action. The turn limit stops new decisions while replies and physical effects can finish.
- Each person starts with a separate [Life](../host/life.py) database. The [review](../host/social_review.py) checks frame bytes, quoted words, source dates, earlier notebook revisions and recorded outputs. On replay the host rebuilds each life in a temporary directory, verifies the complete provider requests and compares the private histories and entire spectator archive. Saved ranking references allow similarity reads to replay without an encoder.

The [optional rooms](../src/content/social.ts) and [personal circumstances](../host/social_cases.py) hold the roles, duties, hearing paths and trial lengths. The live trials use the unchanged milestone 6 interface. A person can remain silent, refuse, misinterpret what they saw, change course or try an unsupported action.

## Results

These are single encounters for each live condition. Actual words, gestures and call durations varied. Use the [matched controls](../host/social_checks.py) for comparisons that require everything else to stay fixed.

### What the clerk could know

| Live room | What reached the clerk | Decision and source |
| --- | --- | --- |
| Direct | Courier at ticks 14 and 43. No steward report. | At 63 the clerk planned to receive the parcel before noon and cited `sense:6`. At 81 they cited the confirmation and their plan. |
| Account | Steward’s question at 21, report at 48. Neither courier pledge was audible. | At 63 the clerk still had a question. At 91 they attributed the deadline to the steward, cited `sense:12` and the earlier plan, and wrote a receiving duty. |
| Neither | No intelligible words from the desk. | At 24, 113 and 203 the clerk still lacked a return time. Their only note came from their existing duty. |
| Misleading, partial | The clerk and steward asked questions at 24 and 26. The courier’s promise arrived at 47. | The limit left one complete turn per person. The steward had no second turn to give an account. |

The clerk in **Account** was already thinking when the report arrived. The decision returned at 63 could use the steward’s earlier question but did not have the report. The new input at 70 contained the report. This is why a timestamp on a reply alone cannot establish what the speaker knew.

The two people at the desk also changed their plans. In **Account**, the courier recorded a commitment at 13. The steward heard the pledge, cited it in a standing note at 48 and sent a report. The later acknowledgment reached the steward at 91. No shared promise flag, automatic acceptance or deadline was added to the world.

**Two checks separate an audible change from a hidden one.**

1. In the controls, change the parcel from green to red. The clerk’s full private record and requests remain identical in **Direct** and **Neither**. In **Account**, the first difference is the steward’s description at tick 62. Only the reported words change in the request at 70. The clerk’s output and note change at 82. Keeping the parcel green and giving a false after-dark report produces the same sequence.
2. In a second, offline comparison, replay **Account** with the two roles at the desk on fixed commands. Change the courier’s words from before noon to after dark but keep the steward’s before-noon account. The steward now hears the changed promise. The clerk’s complete packets, images, targets, timing and private history still match. All five live clerk calls and three control calls replay from their original inputs. This demonstrates what the listener could distinguish. It cannot establish whether a free steward would lie or how a fresh model sample would respond.

### Gestures and response

**Two gates.** The guide pointed in all four trials. At tick 30 each unscreened visitor received the tick 20 and 30 pictures with no spoken direction. Both identified the intended side at 43. Verbal confirmation reached their next requests at 50. One visitor crossed the right gate at 259. In the left-gate trial, a replacement walk failed with a blocked path at 64. The two visitors behind silk heard directions relative to the guide, tried to get around the screen and crossed neither gate during the recording.

**Bows.** For each distinct picture attached to a guest’s call during the host’s gesture, render the saved pose again, verifying the original PNG. With the same camera and occluders, remove the gesture, then separately reverse just the host’s gaze. Counts below are changed pixels in a 448 × 280 picture. Interpretation comes from the guest’s explicit account. A polite reply alone says little about which detail the guest noticed.

| Live condition | Physical evidence in attached pictures | Guest’s interpretation | Response |
| --- | --- | --- | --- |
| Clear, eyes level | At 30, removing the bow changed 12,331 pixels. Gaze changed 171. | Described a warm welcome. No gaze claim. | Thanked the host at 43 and asked how to address her. |
| Clear, eyes lowered | At 20 and 30, gaze changed 182 and 231 pixels. At 50 the bow still changed 25,278 pixels and gaze changed none. | Mentioned hearing the welcome and their own bow. | Continued bowing, then thanked the host at 63. |
| Silk, eyes level | Host turned and spoke without bowing. | Guessed someone was holding the panel, then described the welcome. | Thanked the host at 93. |
| Silk, eyes lowered | Host stepped sideways, then bowed. At 60 and 70 the bow changed 7,142 and 15,857 pixels. Gaze changed none. | Also guessed someone was holding the panel. No report of the host’s gaze. | Thanked the host at 81. |

All four guests chose their own bow from the opening image, before receiving a view of the host’s gesture. None explicitly identified the host’s eye position. Silence about a visible detail leaves recognition unresolved. The panel was fixed scenery, so both guests’ tentative accounts of someone holding it were unsupported. There is no score for a hidden motive.

**Matched controls.** The partners spoke identical words within each pair. With the sightline open, reversing the hand or gaze changed only the image from tick 40 in the recipient’s requests, including later reattachments. Switching the hand changed 4,319 pixels and switching the gaze changed 222. Behind silk the pointing action was hidden. The bow still changed 5,186 pixels at 40, while reversing gaze changed zero. Each hidden pair had identical recipient histories and complete requests, including speech, image bytes, targets, timing and outputs.

### Exchange and refusal

The live pair both tried to exchange the item. The first offer was out of reach at 86. The recipient found no offer at 128. The second offer and acceptance started at 124 and 175. Their projected points were 88 mm apart, beyond the existing [55 mm contact tolerance](../src/world/contact.ts). The acceptance failed at 247. The giver kept the load. Neither cooperation nor overlapping hand silhouettes transfer ownership.

In **Refusal** the recipient declined at 25. The giver heard the refusal, stopped the offer at 58 and asked about a possible delivery. The recipient could have chosen otherwise. No rule withdrew the offer for them.

The recorded **Handoff** aimed 42 mm apart. Both that weight and a paper slip in **Paper** transferred once at 195. A refusal, a timeout and a late acceptance after withdrawal left the original owner unchanged. The late attempt failed at 309 even though its earlier picture showed the item. The [graphics-free tests](../tests/shared.test.ts) also exercise simultaneous reaches for the same item in both reply orders.

### Time, calls and cost

The live study used the local Pi wrapper with `gpt-6.3-astra`. The study ran after the separate milestone 7 hosted run. The ledger reached the agreed **144 attempts** with zero retries and zero pending requests. There were 383,394 input tokens and 9,206 output tokens. Image totals count attachments, including repeated pictures.

| Live conditions | Final decisions | Private reads | Images | Reported tokens | Sum of waits | Overlaps counted once |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Four gates | 20 | 5 | 41 | 65,213 | 81.44 s | 62.27 s |
| Four greetings | 20 | 10 | 49 | 78,133 | 99.29 s | 67.75 s |
| Willing exchange | 16 | 9 | 53 | 74,438 | 81.47 s | 51.37 s |
| Refusal | 8 | 6 | 26 | 40,227 | 46.04 s | 27.97 s |
| Three hearing paths | 30 | 13 | 78 | 122,143 | 155.40 s | 79.63 s |
| Partial opening | 3 | 2 | 5 | 11,948 | 26.17 s | 12.65 s |
| Two known-image probes | — | — | 2 | 498 | — | — |
| **Total** | **97** | **45** | **254** | **392,600** | **489.82 s** | **301.64 s** |

The last two columns cover dispatch through reply on the shared clock, before the one-sixteenth speed conversion. They exclude the probes, camera waits, private tool execution and gaps without calls. Two or more requests overlapped for 156.34 seconds across encounters. Peak concurrency was three. The median decision or read call took 3.39 seconds and the 95th percentile took 4.75 seconds. These measurements describe this run only.

**Budget stop.** The limit was reached when a new turn tried to start while the courier’s first request was still outstanding. All five charged requests in that room finished. The host waited for them, saved the waits and left the incomplete encounter out of the completed set. The offline `--seal-at-limit` operation reconstructed one complete turn for each person and settled the physical work with no further choices. The original planned turn limits are preserved and the study is now replay-only.

For a new study, `npm run social -- --live --out PATH --limit N` spends subscription quota. Run the [perception check](../README.md#local-development-and-verification) first. Use a separately agreed budget and a separate path, and stagger hosted runs. The per-directory limit includes probes, invalid responses and retries. A resumable interruption can use the same directory and settings. At the cap, `npm run social -- --seal-at-limit --out PATH --limit N` is an optional offline close for a room with at least one complete turn per person, no pending dispatches and no open reads. A partial read stays uncommitted. Replay never dispatches a missing request.

### What can a turn limit hide?

The original [milestone 6 timing comparison](milestone-6.md#timing-and-attention) preceded the change that keeps a reminder pending when a voice or other cue wakes someone early. On both `main` at `41b07f1` and this branch, running its four-turn assertion against the revised policy missed the same seven points and five utterances. The historical check now explicitly selects its original policy. A [separate check](../tests/shared_timing.py) measures the policy used for each person in this study. Neither command changes the runtime scheduler.

```sh
npm run court:timing -- --out test-results/social/m6
npm run social:timing
```

Both use one stationary observer, 17 watches of 24 seconds each and the same fixed replies at quarter speed. The observer asks for reconsideration after four seconds on every turn.

| Policy and cutoff | Calls | Images | Cues delivered |
| --- | ---: | ---: | ---: |
| Original, four turns | 68 | 134 | 40/40 |
| Original, five turns | 85 | 168 | 40/40 |
| Retained reminders, four turns | 68 | 128 | 28/40 |
| Retained reminders, five turns | 85 | 169 | 40/40 |
| Retained reminders, turns opening through tick 1320 | 192 | 383 | 40/40 |

Every cue missing after four turns began after the fourth request opened. In the unshifted conversation the reminder opened that request at 320. The question arrived at 391 and the fifth request included it at 400. Continuing through the time window added 107 calls across the 17 scenes without supplying another scored cue. Use both elapsed time and turn count when comparing different attention schedules.

## Verification and limits

- The 79 Node and 56 Python tests passed. A new control run matched the original 21 summaries, 102 dispatch records, 101 accepted replies, one intentional timeout and all archives. The controls attached 167 images. Each of the 13 complete live encounters and the partial opening replayed exactly.
- The offline browser checked 244 character calls, 1,810 source references and 949 gallery views across 35 archives. It checked desktop and phone layouts, ownership after seeking and the ability to open earlier views. The two known-image probes are outside the encounters.
- The 50 single-character controls ran and replayed with 231 recorded calls. The gallery matched all 1,090 selected views after seeking. The full earlier host suite, perception and continuous checks and both production and offline gallery tests passed. At 1080p on Apple M4 with the existing stand-ins, the gallery measured 111.8 fps with one figure, 111.6 with five, 86.7 with ten and 110.2 following one of five. These are rendering measurements without hosted inference.
- These short encounters use the milestone 6 mind. Autonomous deception, reliable cooperative contact, sustained interaction and integration with the separate milestone 7 branch remain open. Preserve the failed reaches, missed cues and uncertain interpretations for review.
