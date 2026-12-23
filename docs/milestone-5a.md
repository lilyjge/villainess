# Milestone 5A · Working memory across decisions

**23 December 2026.** Keeping earlier views helped her recognize when to stop. The green box stayed in its new spot in all four trials with working memory and all four with earlier images alone. With the current view alone, it ended up in her hand in every trial.

The most revealing mistake happened after a successful move. On the third green box trial, the character moved the box 247 mm to the right, clear of its starting footprint. At the next decision she saw a box on the right and an empty space on the left. She picked it up, put it almost back where it started and picked it up again. With the opening image and her own short record, she made a similar move, recognized completion and left the box alone.

Open `test-results/memory/review.html` and select **Move 3**. Expand **Compare intentions and results turn by turn**. Follow an action to inspect the evidence, hand state, aim and result. The [run guide](../README.md#working-memory-across-decisions) covers offline reconstruction and a fresh study.

## What changed

The local Pi wrapper served `gpt-6.3-astra`. Each decision paused the same 60 Hz simulator. Every branch used the same goal, field order, action schema, reporting instructions and decision budget within its set. The instructions asked for a destination if she chose one. They supplied no preferred spot, direction or strategy. Every reply assessed progress **before** the proposed action. Each branch continued through its budget, even if she reported completion.

| Condition | Earlier private views | Earlier written context |
| --- | --- | --- |
| Current view | None | None |
| Earlier views only | Opening and latest prior view | None |
| Working memory | Opening and latest prior view | Opening and two most recent turns |
| Full history | Every prior decision view | Every prior turn |

All conditions retained current first-person vision, goal, body state, last effect and the same sensory selection rules. Inspection can include a previous touch on each hand, so even the current-view control has some evidence of recent events. We removed the automatic extra pre-grasp image used in milestone 4 from the common input. Only the current image could guide a physical attempt. Earlier images could be cited, including after the three-second depth buffer expired.

The [private record](../host/memory.py) kept the character’s report, separate identity guesses, sources, intention, attempt and speech alongside sensory evidence and the next body and cue samples. The model can misdescribe an image. Its guesses and reports have no authority over the world. The host reconstructed context locally from validated replies and private observations, with no provider conversation state. No simulator audit, evaluation, other trial or developer gap entered that record.

## The green box

The same unnamed object and task returned from [milestone 4](milestone-4.md). Each of four opening choices began a set of matched five-decision branches. She chose the right side in every opening, grasping with her right hand in sets 1, 2 and 4 and her left hand in set 3. The table shows displacement from the original centre and the percentage of its original footprint still covered. The stricter review criterion for a clear move was zero overlap. She never saw that threshold.

| Set | Current view, first placement | Current view, second placement | Working memory, only placement |
| --- | --- | --- | --- |
| 1 | 21 mm · 65.5% | 13 mm · 77.8% | 190 mm · 0% |
| 2 | 16 mm · 72.1% | 13 mm · 77.8% | 190 mm · 0% |
| 3 | 247 mm · 0% | 21 mm · 68.6% | 225 mm · 0% |
| 4 | 23 mm · 65.6% | 5 mm · 90.6% | 193 mm · 0% |

- **Current view.** Three first placements changed the stated destination from right to left. Set 3 kept it, then reversed direction on the next reach. All four followed the same reach, place, reach, place, reach sequence. None reported completion. All ended holding the item, so final resting displacement and overlap are undefined.
- **Working memory.** All four followed the original destination, reported completion at decision 3 and waited on decisions 3–5. The four releases were also the final positions. Every first completion report cited both the opening and current frames.

**How much did the written record add?** After the two main tasks, we replayed all four openings and kept the same image selection as working memory while removing prior written turns. For decision 2, every field except history matched the working-memory request. Later inputs could diverge with her actions. She placed right at 192, 193, 227 and 187 mm from the origin respectively, with zero overlap. She recognized completion on decision 3 and waited through decision 5 in all four. These runs show no extra success from written history on this task. They do not separate the effect of the opening frame from that of the most recent view.

## The longer errand

She had eight decisions to exchange the positions of two objects, with no suggested sequence. A swap counted when each resting centre was inside the other object’s original footprint. The [score](../host/continuity.py) uses archived geometry. A report of completion counted as recognition only when the condition already held.

| Context | Set 1 errors, teal / yellow | Set 2 errors, teal / yellow | Physical swaps | Recognized |
| --- | --- | --- | --- | --- |
| Current view | 22 / 42 mm | 5 / 35 mm | 2/2 | 0/2 |
| Working memory | 12 / 9 mm | 8 / 10 mm | 2/2 | 2/2 |
| Full history | 9 / 9 mm | 11 / 10 mm | 2/2 | 2/2 |

Every run followed the same sequence. She took teal with her left hand, took yellow with her right, placed yellow on the left and teal on the right, then waited four times. The current-view reports drew on the two remembered pressure changes but correctly expressed uncertainty about the starting layout. In both memory conditions she identified the exchange on decision 5 and stayed confident. The recent tactile evidence and visible loads may help explain why a swap was possible even without the written history or opening image.

The shared opening controlled for her first choice. The two history conditions also shared decisions 2 and 3, when their inputs were identical. Their first different inputs arrived on decision 4. Full history retained the second view. In the bounded condition she had the opening, latest prior and current views. The difference in the final teal error favoured a different policy in each set. The shared yellow placements provide no independent comparison of the two policies.

## Cost and interpretation

The table counts the images and reported tokens needed to reproduce each branch separately, including its shared prefix. The ledger counts shared calls once.

| Task | Context | Decisions | Images | Mean tokens per decision |
| --- | --- | ---: | ---: | ---: |
| Move | Current view | 20 | 20 | 1,731 |
| Move | Earlier views only | 20 | 48 | 1,953 |
| Move | Working memory | 20 | 48 | 2,356 |
| Swap | Current view | 16 | 16 | 1,740 |
| Swap | Working memory | 16 | 42 | 2,568 |
| Swap | Full history | 16 | 72 | 3,243 |

Across 18 trials there were 108 decision steps, 92 distinct decision requests and two image probes. All 94 requests succeeded without retries. The host counted 226 image attachments. The wrapper reported 201,685 input tokens and 10,518 output tokens. Median latency was 4.59 s and the 95th percentile was 6.84 s. No monetary cost is inferred from subscription usage.

Full swap history used 26% more reported tokens than working memory and added 30 image attachments across two runs. Both retained the opening frame. For a short visual task, keep the opening view. When written context is needed, the bounded record is a reasonable starting point. Only one decision explicitly cited a previous written turn, the second choice in Move 3 with working memory. The exchange did not include an images-only control, so the extra value of the written record there remains unknown.

Offline replay matched all 18 private runs and their archives. The standalone gallery reproduced the saved pixels and ticks across 354 decision and result frame checks, counting repeated views. The original 62 milestone 4 trials and ten field-order comparisons also replayed exactly.

The study covers one camera setup, a repeated goal and a small number of matched starts. It cannot establish general success rates, prove that a cited image caused a choice, or show how she would resume an interrupted obligation. No interrupt or concurrent inference ran.
