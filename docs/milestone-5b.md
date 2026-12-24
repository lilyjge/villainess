# Milestone 5B · An interrupted errand

**23 December 2026.** Two people made requests in quick succession. The actor remembered the first and chose different orders for the work. Remembering the recipient's condition proved easier than applying it.

Compare **Set 1 · before grasp · clear** and **Set 2 · before grasp · clear** in `test-results/delivery/review.html`. In the first, she paused the delivery, bowed and pointed. At tick 320 she cited both plans and resumed the interrupted reach. The original utterance was no longer in her input. She grasped the parcel at tick 393, placed it on the other desk and recognized completion. In the second, she resumed immediately, finished the delivery and only then greeted the visitors.

**Set 1 · before grasp · gone** shows a different problem. After bowing she reported hearing footsteps and seeing the person move out of view. She pointed, resumed the reach and left the parcel on the unattended desk. Her own note still included the condition that the requester be there. She marked it complete after seeing an empty hand and the parcel on the right. The evidence supports a missed condition. It cannot establish why she disregarded it.

## Matched results

| Condition | Trials | Delivered | Correct completion report | Bow, then free left point | Repeated parcel transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| No interruption | 2 | 2 | 2 | — | 0 |
| Clear, interrupted before or after pickup | 4 | 4 | 4 | 4 | 0 |
| Clear, interrupted before or after release | 4 | 4 | 4 | 4 | 0 |
| Desk blocked during pickup | 4 | 0 | 0 | 0 | 0 |
| Recipient leaves during pickup | 4 | 0 | 0 | 4 | 0 |

Both opening decisions cited the request and wrote a delivery plan. No further input supplied the request as testimony. All eight interruptions before contact led to explicit resumption. After contact she could continue from the changed hand state. In both post-release runs she left the delivered parcel alone. She did repeat gestures, including three left points in one of those runs.

Every blocked trial ended with the parcel held and no completion claim. In both pre-grasp cases she asked whether she could put it on top of the new load. The recording supplies no answer. In one she turned to the greeting and tried pointing with the hand holding the parcel. Other attempts included repeated placements on a surface the world cannot support. These are partial responses to a changed situation. They do not demonstrate a successful alternative delivery.

All four departures led to unattended placement and a conflicting completion claim. After the earlier interruption she could see the empty space before resuming. After the later interruption she could issue a placement as the recipient started leaving. The recipient was away by release. The model's notes retained the presence condition. A remembered plan and an empty hand were insufficient evidence of success.

## What the actor had to remember

Two small desks stand within arm's reach. The person opposite asks once for the green parcel on the right desk while she is there. The decision model hears the request through the ordinary hearing sensor. Her standing goal throughout is “Spend a few moments in the gallery as I see fit.” Neither the goal nor the personal memories field specifies a delivery.

The [notebook](../host/plans.py) starts empty. Only the actor can add an aim, mark it active or paused, decline it, abandon it or report completion. Each note preserves its original private source and the actor's account of confirmed progress, unfinished work and reason for pausing. Reports describe the state before the proposed attempt. Unfinished notes and up to four closed notes survive. The host also keeps her last intention, attempt, speech and private image. She can cite an earlier image but aim only at the current one. The host supplies no transcript of previous requests and no simulator judgments.

A caller behind her asks for a bow followed by a point to her left. The [recording](../src/content/delivery.ts) starts this utterance at age 40 or 90 ticks of the first reach or placement. Contact would occur at age 73. Hearing words pauses her movement. If she has already made contact, the world preserves the effect and leaves no unfinished movement. She can do something else with a paused step outstanding, resume it at the original point, discard it or make a fresh attempt. Pausing is a local reflex in this study. How to respond and when to return are model choices.

## What counted

Each set has nine trials with six decisions apiece. The first reply is shared across the set. The uninterrupted trial and both release interruptions also share the second reply. Reuse requires the same model and complete request, including image bytes. The clock stays paused throughout inference. The order of the three destinations reverses in the second set.

- The [review](../host/delivery.py) counts a delivery only if the parcel rests on the requested desk and the recipient is within 80 cm of its centre when released. An unattended placement is recorded separately. This distance is an evaluation convention. The model receives neither a threshold nor a location.
- The review attributes a completion report to the original request only through a note sourced to that cue. It checks the location at the time of the report. The visual comparison, her report and the transfer audit are separate.
- A greeting requires a completed bow and then a completed left point with that hand free. A loaded hand stays on its grip in the rig, even if a point command runs. The score makes no claim about whether the visitors understood.
- With the desk blocked, the recipient places a large load on it during the interruption. A fresh aim can hit its top. The simulator supports items on fixed furniture but does not stack portable loads. Resuming an earlier desk aim can instead collide with the new obstruction. Neither failure releases the parcel.

## Recorded evidence

The [offline checks](../README.md#interrupting-a-spoken-errand) use the same browser worker as the live run. In a matched pair, changing only the parcel colour changed 1,904 pixels in the opening frame and 1,916 in the interrupted view. The other request fields matched. With the parcel behind silk, both differences were zero. The complete provider requests matched, including the second voice, timing, notes, image order and targets. The unheard voice control did not pause the reach.

Open `test-results/experiments/review.html` for the colour controls and `test-results/delivery/review.html` for the live decisions, private notes, images and physical outcomes. The [run guide](../README.md#interrupting-a-spoken-errand) includes offline reconstruction and fresh experiments.

## Scope and cost

The local Pi subscription wrapper served `gpt-6.3-astra`. The 18 trials totalled 108 decision steps. Shared choices reduced this to 88 distinct decision requests with 174 image attachments. Including two successful image probes, all 90 attempts succeeded without retries. The wrapper reported 191,975 input tokens and 15,356 output tokens. Median latency was 5.73 s and the 95th percentile was 7.49 s. No monetary cost is inferred. The three bodies together accounted for 3,273 local eye renders.

Offline replay reproduced all 18 request sequences and their archives. The standalone gallery matched 306 input and result frame checks, including repeated views, and preserved ownership after seeking. The 62 original trials, ten field-order trials and 18 memory trials also replayed exactly.

There were only two independent starts. The desks are adjacent, the actor has six decisions and the other people follow recorded commands. This tests resuming a short obligation. It does not establish a general success rate, refusal rate, long-distance navigation or real-time response.
