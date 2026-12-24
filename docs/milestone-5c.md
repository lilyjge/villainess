# Milestone 5C · The court keeps moving

**23 December 2026.** A five-second reply could still guide a hand to the exact place the actor saw. It could also arrive after a walk ended, a hand closed or another person interrupted her. Across 53 trials, 56 of 185 replies arrived after the actor’s activity had changed. The simulator discarded them. All 129 current replies were accepted.

Open `test-results/continuous/review.html` after following the [run guide](../README.md#reasoning-while-the-clock-runs). Try **conversation · local**, **1× · walking · open · left** and **Moved paper**. Each step shows what the actor received, what she proposed and what the world did while she waited. Red intervals are discarded replies. The ledger counts reused decisions once.

## What changed during a decision

At tick 70 the walking observer had about half a second left to walk. The left-pointing guide had already lowered her arm. The first reply arrived at tick 374, after the observer had stopped. She could no longer issue that walk from the original body state. At tick 380 she received the earlier point, the words “This way.” and a new view. She chose the left gate again at tick 680 and crossed it. At one-sixteenth speed the same first answer arrived before the walk ended and she crossed on that attempt.

- The [world](../src/world/world.ts) runs at 60 ticks per simulated second. Each person samples a private camera every ten ticks, alongside hearing, touch, temperature and changes of body state. The [local filter](../src/perception/watch.ts) updates on sensory events and selects a view on a change or after two seconds without a selection. A selection can pass without a hosted request.
- The [scheduler](../src/agent/scheduler.ts) permits one unresolved decision per actor. During a request, the [host](../host/attention.py) sends elapsed ticks while the subscription client awaits a reply. A final catch-up uses the measured duration including validation and any retries. The simulator advances between decisions without waiting on a wall clock. Replay uses the original elapsed time at the same speed.
- She can set ordinary, watching or busy attention, choose a two-, four- or eight-second reconsideration interval and continue an activity without restarting it. The local schedule honors these choices. The periodic comparison requests a decision every four seconds from the preceding dispatch. Both wait for a private view and allow a fresh request after rejection. Both charge earlier images to the budget.
- [Pending aims](../src/agent/pending.ts) keep the requested depth projections beyond the usual three-second history. A different life or an intervening activity revision invalidates movement, speech, changes to notes and new attention settings together. Elapsed time alone does not void a choice. Someone else moving the target leaves the original surface point fixed.
- The actor retains intervening sensations and can receive one earlier view of a brief change. Motion takes priority over an earlier voice frame. A stale answer can return its unheard testimony and an earlier view to the inbox. Only the newest view can guide a subsequent aim. The initial three-view gate sequence keeps the original milestone 4 targets. Only the actor writes her [private plans](../host/plans.py).

### A voice and a moving target

At tick 1 a neighbour asked her to wait. The neighbour picked up the item at tick 83 and moved it 165 mm by tick 218. In both trials the initial aim was on the original item. Both reaches missed. The two follow-up decisions made during those reaches were stale. Both fresh inputs retained the words. The speaker uttered them once.

| Target | First reply tick | Aim from original top centre | Miss tick | Later result |
| --- | ---: | ---: | ---: | --- |
| Paper | 312 | 8.9 mm | 385 | A new aim picked it up at tick 1145 |
| Weight | 369 | 3.2 mm | 442 | She waited and asked where the item went |

The [recorded checks](../tests/continuous.mjs) also hold each initial reply for exactly five seconds, compare the resulting world point to the original camera projection and verify that only the neighbour transferred the item. Independent [graphics-free checks](../tests/pending.test.ts) cover still targets, a changed life, superseded work, a duplicate reply and the same hand movement continuing through a fresh answer.

## Matched clocks

Before hosted decisions, all 62 original [milestone 4](milestone-4.md) trials and ten field-order comparisons replayed from their saved commands. Each paused input and outcome matched. The [retimed runs](../host/recorded.py) used the successful decision latency from each receipt, excluding caption generation, invalid attempts and session setup. Later gestures repeated the recorded UV on that turn’s current frame. These controls made no new decisions.

| Recording | Clock | Stale / decision steps | All camera draws | Render time | Transfers by all people |
| --- | --- | ---: | ---: | ---: | ---: |
| Original | Paused | 0 / 69 | 1,961 | 11.29 s | 7 |
| Original | 1/16× | 0 / 69 | 2,080 | 11.82 s | 7 |
| Original | 1× | 30 / 69 | 4,079 | 23.26 s | 7 |
| Field order | Paused | 0 / 10 | 740 | 4.06 s | 1 |
| Field order | 1/16× | 0 / 10 | 756 | 3.99 s | 1 |
| Field order | 1× | 4 / 10 | 952 | 5.10 s | 1 |

The original 69 steps used 68 distinct decisions because both inspections shared a first choice. All 30 stale baseline decisions came from walking, including the six glance controls. An earlier calibration also interrupted the actor’s own reaches. Her moving sleeve uncovered the desk, causing a new choice before contact. The correction below restored the transfer counts before the live study.

The live speed comparison used one uncaptioned image trial per original condition, 18 pairs in all. The first request, answer and measured latency were shared between speeds. The order reversed by gate direction. Each inspection pair also shared its first gaze. Further decisions used the resulting private evidence. The per-task choice limits came from milestone 4, with one extra attempt available after a stale answer. Both paper positions and both object moves continued through the final observation budget, even after contact. The original baseline stopped early on success.

| Same 18 starting conditions | Decisions | Stale | Supplied images | Reported tokens | Camera draws | Render time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original paused subset | 25 | 0 | 47 | 40,557 | 569 | 3.28 s |
| Moving at 1/16× | 32 | 6 | 58 | 75,683 | 812 | 6.71 s |
| Moving at 1× | 38 | 12 | 70 | 89,774 | 2,568 | 28.37 s |

Rows count each use of a successful answer, including matched repeats. The ledger below counts each hosted request once. The newer instructions also include the field order, notes and attention choices, so the cost difference includes more than elapsed time.

- **Gates.** At both speeds she reported and cited all four visible points and crossed all four intended gates. The normal-speed walking trials needed a fresh decision. In the corresponding paused subset she crossed two of four. The earlier field-order comparison already achieved eight of eight. These results cannot attribute the improvement to the clock. She never crossed behind silk. One opening answer shared between speeds guessed the wrong direction. She also followed both incidental glances at both speeds.
- **Hearing and inspection.** She turned 180° toward the knock and 80° in silence at both speeds. She looked at the partly screened item and described a turquoise shape with a seam at both 448 × 280 and 896 × 560. The partition stayed in place.
- **Handling.** She picked up each sheet once. The first loose object moved 182 mm at slow speed and 172 mm at normal speed. The second moved 230 mm and 237 mm. Every final footprint cleared its starting area. The two-second reconsideration often began shortly before a 2.25-second manipulation ended. Each speed lost six replies during handling, even with no other person present.

## Interruptions during inference

The nine [spoken errands](milestone-5b.md) ran again at normal speed with a shared opening decision. During every reach and placement the host made a fresh request, even when another trial had seen the same input. All eight interruptions arrived during a live request, before the final clock adjustment. Each paused movement on the tick of the voice. The actor received the words in her next input 126–226 ticks later, a median of 2.85 simulated seconds. Four waits exceeded three seconds.

In **before release · clear**, she began placing the parcel after tick 924. She was deciding whether to continue when the caller spoke at tick 964. The world paused her arm with the parcel still in hand. Her reply at tick 1187 was stale. At tick 1190 she received the caller’s words, her paused placement and her own delivery note. She chose to resume at tick 1524. She released the parcel once at tick 1597 and finished the greeting at tick 2995.

| Condition | Trials | Delivered and recognized | Bow then free left point | Claimed an unattended delivery |
| --- | ---: | ---: | ---: | ---: |
| No interruption | 1 | 1 | — | 0 |
| Clear desk, interrupted | 4 | 4 | 4 | 0 |
| Desk blocked | 2 | 0 | 1 | 0 |
| Recipient gone | 2 | 0 | 2 | 2 |

She cited the original plan later in all nine trials. On the clear desk she resumed both movements interrupted before contact. After contact she continued from the changed hand state. No parcel transfer repeated. Both blocked trials ended with the parcel held. The world still cannot stack portable loads. In **before grasp · gone** she finished the greeting first and then aimed a new reach. She eventually left the parcel on the unattended desk and declared the errand complete. The same error occurred with the clock paused.

Each trial allowed six current decisions and up to four extra requests to replace stale answers. There were 88 decision steps, including 34 stale replies. The one-time request never entered the standing goal. The other people followed recorded commands.

## Attention at equal image budgets

Each live pair used four image attachments per schedule, counting earlier frames. The observer started with the same view and chose a bow. The clock ran at quarter speed during inference. Each scene continued for at least 12 simulated seconds even if the budget ran out. The periodic conversation finished at 14 seconds. The busy room included glances, bows and two silent points. The conversation included two utterances with a point between them.

The [scorer](../host/timing.py) counts a cue as supplied if a decision contained the words or a picture taken during the point. It measures the first usable reply from that cue’s onset and checks directional citations separately. The [image check](../tests/attention-evidence.mjs) re-renders each supplied view from the saved pose and changes only the pointing hand. A visible difference establishes that the movement could be seen. Interpretation and any action still need separate evidence.

| Scene | Schedule | Missed cues | Decisions | No new cue | Stale | Render time | Reported tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Quiet | Periodic | — | 3 | 2 | 1 | 1.35 s | 6,685 |
| Quiet | Local | — | 4 | 3 | 0 | 1.18 s | 8,656 |
| Busy | Periodic | 2 of 2 | 3 | 2 | 1 | 1.12 s | 6,681 |
| Busy | Local | 1 of 2 | 4 | 2 | 0 | 1.15 s | 8,674 |
| Conversation | Periodic | 1 of 3 | 4 | 1 | 0 | 1.65 s | 9,008 |
| Conversation | Local | 1 of 3 | 3 | 0 | 0 | 1.18 s | 6,865 |

- In the busy room the first point began at tick 127. Local attention selected tick 130. Reversing the arm changed 3,849 pixels. She replied 1.03 seconds after onset and noticed raised hands but did not identify the direction. The second point reached neither set of decisions.
- In conversation the periodic decisions included both utterances and missed the point. Replies arrived after 4.03 and 2.87 seconds. She asked for the direction again. With local attention the first reply arrived after 1.57 seconds. A view saved during that request at tick 140 showed the point. Reversing the arm changed 4,255 pixels. With that view beside tick 200 she cited the leftward point correctly, 2.45 seconds after it began. The second utterance reached her ears after the image budget ran out.
- Each schedule spent five follow-up requests without a new scored cue. Some checks were useful. Excluding checks after a stale answer or with body progress leaves two periodic checks and one local check. The conversation produced two physical pauses under the periodic schedule and one under local attention. Both resumed once. There were no physical interruptions in the quiet or busy room. With local attention she offered help a second time in each of those rooms despite hearing no answer.

### What if the guide moves half a second later?

The [timing comparison](../host/phases.py) repeats the busy scene and conversation at eight offsets from 0 to 3.5 seconds in half-second steps. Each schedule and image limit also has one quiet run. These 68 offline runs use a stationary observer who chooses to continue and reconsider in four seconds. Each request takes five wall seconds at quarter speed. Every trial lasts 24 simulated seconds with 290 camera draws. Each row below covers 24 points and 16 utterances.

| Images per trial | Schedule | Cues missed out of 40 | Of which speech | Requests | No new cue | Median response for captured cues |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 4 | Periodic | 20 | 3 | 63 | 28 | 3.15 s |
| 4 | Local | 15 | 8 | 59 | 17 | 1.40 s |
| 5 | Periodic | 14 | 0 | 76 | 35 | 3.90 s |
| 5 | Local | 0 | 0 | 70 | 13 | 1.40 s |

In conversation, local attention spent its third and fourth pictures on the earlier point and the current view, leaving no request for the follow-up question at any offset. A fifth picture covered that question in these scenes. The medians exclude missed cues. The scripted observer tests the timing of supplied evidence only. The live comparison has a single shared opening and one example of each schedule in each room. These results cannot set a general budget or establish a rate of correct interpretation.

## Checking the motion filter

The [comparison](../src/perception/flow.ts) projects each visible patch back into the preceding camera using the two private depth buffers. It compares brightness on 8 × 8 pixel patches and looks for local groups of changed surfaces. Depth order and the image edge help distinguish newly visible areas. No scene labels or other people’s intentions enter the comparison.

- Walking without a signal changed all nine raw samples in the first 90 ticks. Compensating for the walk produced no alerts. A point in either direction triggered once at tick 30. A person moving aside triggered a separate alert for the revealed area at tick 50.
- The actor’s moving sleeve initially caused false alerts. With the original recorded actions only three slow and six normal transfers occurred. Discounting changes within 1.1 m of the camera during arm movement and the first view afterward restored all seven at both speeds. A distant point still registered during her own gesture. A real change close to her hands can be missed.
- Reversing a visible point at tick 40 changed 4,320 pixels standing and 3,248 walking. With silk in front of the guide the entire provider requests matched, including images, timing, notes and targets. In the six-second delayed conversation, only the saved view from tick 140 differed, by 4,255 pixels. Both current views at tick 370 were identical and only these could guide an aim. Behind silk the two full inputs matched again.

## Cost and scope

The [local Pi wrapper](../host/model.py) used `gpt-6.3-astra`. Across the 53 trials the clock advanced 966.8 simulated seconds. The first execution of each of the 152 distinct decisions advanced the worker at least 15 times while awaiting a reply, 5,360 times in all. Rendering all people’s eyes took 170.81 wall seconds on this machine. Rendering times depend on hardware and load.

| Counted event | Total |
| --- | ---: |
| Camera draws across all people | 13,823 |
| Local updates for the observer after the opening | 5,909 |
| Observer views after the opening | 5,620 |
| Of those views, taken while a decision was pending | 4,325 |
| Local selections | 1,122 |
| Decisions including reused replies | 185 |
| Attached images including reused inputs | 284 |
| Current replies / stale replies | 129 / 56 |

Among the 129 current replies she chose watching 67 times, ordinary attention 60 times and busy twice. She set 106 two-second, 14 four-second and nine eight-second reconsiderations. Three accepted replies continued an activity without replacing it. The short interval can consume a request just before a movement finishes.

| Subscription ledger | Attempts | Retries | Images on successful attempts | Reported tokens | Median latency |
| --- | ---: | ---: | ---: | ---: | ---: |
| Milestone 4 baseline, including probes and captions | 86 | 8 | 150 | 123,587 | 3.37 s |
| Milestone 5C, including two probes | 154 | 0 | 233 | 361,446 | 5.20 s |

The 5C ledger records 337,482 input and 23,964 output tokens. The 95th percentile latency was 6.87 seconds. No monetary cost is inferred. Of the 152 distinct decisions, 53 became stale. The 231 decision images and 360,933 decision tokens imply roughly 76–152 images and 119,000–237,000 tokens for 50–100 requests at this mix. For 50–100 **current** decisions at the observed rejection rate the estimate rises to roughly 77–154 requests and 117–233 images. The deliberate interruptions and reused inputs make this a planning estimate. Multiple independent decision models remain untested.

The clearest reason to keep an earlier image was the brief point that disappeared while she was answering the speaker. Its cost was losing the next question. A useful next comparison would reserve room for a reply to the next speaker and postpone routine checks that fall just before a movement finishes. The present study leaves both choices visible in the record.

Offline replay reproduced all 53 trials with their measured waits. The standalone gallery matched 469 input and result frames and the final item states and transfers after seeking. The [run guide](../README.md#reasoning-while-the-clock-runs) covers the fixed commands, saved recordings, image comparisons and local review.
