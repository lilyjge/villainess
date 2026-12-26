# How one observer decides

A resident can hear a claim, believe it, promise something and still fail to carry it out. These are different events. Inspect the personal view, then check the actual contact on the dialogue timeline. The two records can disagree.

## Where the boundaries are

1. A [world step](../src/world/world.ts) advances every body at 60 Hz. The world alone changes positions, supports, grips and ownership. A [private camera](../src/perception/eyes.ts) sees opaque geometry, including walls hidden from the spectator. A frame means a particular exposure through one pair of eyes. Its depth is held locally only for an eligible aim.
2. [Hearing](../src/world/acoustics.ts) turns sound into local strength, rough direction, intelligible words and, sometimes, a familiar voice. A clear lateral voice can elicit a short glance. A deliberate look takes priority. Independent posture, stepping, blinking and articulation continue during a request.
3. [Attention](../src/perception/watch.ts) compares images with self-motion accounted for, checks touch, intelligible speech and progress. The [scheduler](../src/agent/scheduler.ts) coalesces cues while busy. Reminders use the character's time. A new decision always has a fresh first-person frame. An earlier view can help interpretation but cannot supply a live aim.
4. Each [private history](../host/life.py) stores the person's own dated evidence, previous decisions and revisions. The [working set](../host/cognition.py) selects from it. It cannot read geometry, another person's records, annotations or the answer key. Current evidence, the resident's background and what they previously concluded are separate.
5. The decision model can read privately, speak, make or decline commitments and ask for a movement. It can combine speech with a movement or let earlier work continue. [Movement commands](../host/locomotion.py) accept a known landmark, a relative displacement or a point on an eligible picture. A moving target does not drag an old point along with it.
6. Compare an attempted grasp or release with the load felt afterward. A match does not establish which object is in the hand or where an object landed. A mismatch can prompt another look. The person's interpretation stays private. A missing simulator capability goes to the developer log.

## What informed the design

The research suggests distinctions worth testing. All numerical weights, time constants and capacity settings here are engineering choices. No correspondence between a Python object and a brain region is assumed.

| Evidence | Implementation and falsifiable check |
| --- | --- |
| [Corbetta and Shulman, 2002](https://pubmed.ncbi.nlm.nih.gov/11994752/?dopt=Abstract) review interacting goal-directed and stimulus-driven attention. | An outstanding intention can persist while a sudden voice redirects the eyes. Move a voice behind a barrier and repeat. |
| [Matthis, Yates and Hayhoe, 2018](https://pubmed.ncbi.nlm.nih.gov/29657116/) studied how walkers allocate gaze to the demands of the path. [Johansson et al., 2001](https://pubmed.ncbi.nlm.nih.gov/11517279/) found that gaze leads the hand to relevant contact sites in a manipulation task. | New sessions aim the eyes at the intended contact before the hand arrives. A second deliberate look can overlap movement or speech. The eyes turn toward an observed spot as the walker moves, even if the original target has left. The 75-tick look duration and motor speed are approximations. Foot placement is still a geometric controller. |
| [Cowan, 2001](https://pubmed.ncbi.nlm.nih.gov/11515286/?dopt=Abstract) discusses a small capacity under conditions that constrain grouping and rehearsal. | Start with four recalled entries competing for focus. Vary the slot count in `Attention`. This limit applies to the recalled entries alone. Perception, current conversation and explicit reads have their own bounds. |
| [McDaniel et al., 2013](https://pubmed.ncbi.nlm.nih.gov/23907544/) found separable sustained and cue-triggered routes to prospective remembering. [Anderson and Schooler, 1991](https://journals.sagepub.com/doi/10.1111/j.1467-9280.1991.tb00174.x) relate memory availability to prior exposure and recency. | Active and paused plans receive priority. Recent words or a recognized place can bring back something displaced by other business. Check an unrelated cue and a relevant cue against the same history. |
| [Johnson, Hashtroudi and Lindsay, 1993](https://onlineacademiccommunity.uvic.ca/lindsaylab/wp-content/uploads/sites/4861/2020/07/JohnsonHashtroudiLindsay1993_0.pdf) describe judgments about the origins of remembered experiences. | Preserve the origin of the initial note, each revision, heard words and the person's own report. A reminder carries a local pointer. The trace is intentionally more reliable than human source attribution. Neither remembering a claim nor hearing it repeatedly verifies it. |
| [Wolpert, Ghahramani and Jordan, 1995](https://wolpertlab.neuroscience.columbia.edu/sites/wolpertlab.neuroscience.columbia.edu/files/content/papers/WolGhaJor95_Sci.pdf) study the integration of motor commands with sensory feedback. | A small prediction compares a hand's requested change to sensed load. Repeat with an obstructed motion. This is a categorical check, with no learned dynamics. |
| [Stivers et al., 2009](https://pmc.ncbi.nlm.nih.gov/articles/PMC2705608/) measured short gaps around question and answer transitions in ten languages. | Separate movement and attention from the much slower hosted calls. Speech currently arrives as one onset, with estimated mouth motion. Sub-second conversational timing and incremental comprehension remain open. |

## Reproduce and extend

- Run `.venv/bin/python -B -m unittest tests.test_cognition tests.test_day` for private testimony, interruption, cue reinstatement in two languages, declined intentions, stale frames, mismatched load, call limits and stop handling. The memory tests use tasks unrelated to the palace.
- Run `node tests/day-approach.mjs` for mirrored visible people, a screened pair and two portable objects. Run `node tests/day-perception.mjs` for complete inputs, including timing and action targets, with the spectator moved.
- Run `node tests/day-gaze.mjs` for a second decision during a reach. In the visible trials the actor looks at the intended contact, then speaks and looks aside before a single grasp at tick 73. Switching the hidden load behind an opaque screen leaves the entire requests unchanged at ticks 0, 30, 60 and 90. Neither reach through the screen succeeds. `tests/pending.test.ts` checks the earlier interrupting policy for replay.
- Compare a completed recording with `.venv/bin/python -B -m tests.cognition_replay path/to/session`. The original private histories are reconstructed up to each opening. The alternative input is measured locally and discarded. Only the locked reply drives the world. This check cannot establish what a fresh decision would have been.
- Choose `--memory situated` for the default working set or `--memory recent-completions` for the earlier policy. These flags apply to new sessions. A replay reads the original policy from its ledger.

The lexical cue matcher uses normalized words and overlapping character pairs for unsegmented text. Common terms within a person's candidates count less. Synonyms can be missed, unrelated phrases can match and remembered voices can be confused. A word match never creates a duty. The model can correct or ignore the reminder. The implementation keeps a searchable history and does not try to reproduce biological forgetting, consciousness or human-level reasoning.

### Matched replay check

Two locked recordings used the earlier policy. At each decision opening the comparison checked the exact fresh image, personal context, body, activity, sensations, triggers, tick and eligible coordinates. They all matched. The alternatives used the same prior actions and history. No new decisions were requested.

| Session | Openings | Images before → after | Text bytes before → after | Openings with earlier testimony |
| --- | ---: | ---: | ---: | ---: |
| Gallery roles | 70 | 182 → 129 | 246,061 → 179,906 | 17 |
| Qing roles | 89 | 173 → 155 | 294,240 → 227,252 | 19 |

Text measures compact UTF-8 packets with the image array emptied. It excludes instructions, later reads and responses. These are input comparisons only. They cannot predict billing, dialogue quality or task success. A looser first pass brought up earlier testimony on 108 of 159 openings. Shared articles and honorifics were enough. The current test requires multiple supporting features or a distinctive long word in a newly heard line. Recently heard lines remain available even when they no longer trigger recall. The small number of hand requests yielded three pending and two unexpected load comparisons. These flag occasions for a closer look and provide no independent evidence of object identity.
