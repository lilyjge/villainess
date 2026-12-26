# Milestone 6 · A continuous private life

[Roadmap](../PLAN.md#6-a-continuous-private-life) · [Results](#results-and-limits) · [Run guide](../README.md#a-continuous-private-life) · [Architecture](#character-architecture) · [Mind interface](#the-minds-interface) · [Attention](#attention-decides-when-to-think) · [Research](#sources-and-limits-of-the-analogy) · [Implementation and review](#implementation-and-review) · [Future experiments](#what-would-change-our-minds)

**Complete.** Milestone 6 includes the consolidation previously called 5D. The [results](#results-and-limits) cover 50 recorded controls, 45 hosted trials and a separate 21-day storage test. The design below explains the choices and the longer-term questions they address.

A woman passes through the gallery with a red box while the consort is absorbed in conversation. Weeks later someone asks about a theft. The consort never mentioned the box. Can she go back to what she saw, recognize a detail she overlooked, reconsider an old suspicion and decide what to do while she walks to breakfast?

We want that to be possible, even if the model session ended weeks ago. If a screen hid the box, searching her history should reveal only the screen. If she saw the box, she can still be wrong about what was inside, who owned it or why the woman carried it.

## Character architecture

**The character lives between model calls.** Follow the arrows from the world to see how an experience becomes available to her. Follow them from the final response to see what she can change. The body, senses and attention keep running while the model reads.

```mermaid
flowchart TB
    W["Physical world"]
    B["Body · ongoing actions"]
    P["Private perception"]
    A["Attention and scheduling"]

    M["Persistent character<br/>Personal background<br/>Searchable experience<br/>Intentions and notes"]

    subgraph Turn["One turn of consciousness"]
        C["Assemble working memory"]
        R["Think"]
        T["Private read tools"]
        F["Final response"]
        C --> R
        R -->|Request| T
        T -->|Evidence| R
        R -->|Finish| F
    end

    W --> P
    P --> A
    P -->|All samples| M
    A -->|Wake| C
    P -->|Current view and body| C
    M -->|Recent context| C
    M -.->|On demand| T
    P -.->|Refresh| T
    F -->|Output and notes| M
    F -->|Command and speech| B
    F -->|Reconsider| A
    B --> W
```

The solid arrows show the ordinary flow of evidence and decisions. Dotted arrows show information she can request. A read can bring an old scene into focus or refresh the present view. Neither operation moves her eyes or changes what another person hears.

### What survives the end of a turn?

| Owner | What persists across turns | What it cannot decide |
|---|---|---|
| World and body | Time, ongoing movement, contact and ownership | Whether she considers a promise fulfilled |
| Private senses and attention | Incoming evidence, selected moments awaiting consideration and the next requested check | Whether to stop, answer or accept a request |
| Personal history | Background, sampled perceptions and explicit outputs with their sources | Whether a remembered claim is true |
| Notebook | Her latest intentions, unfinished questions and earlier revisions | Whether a plan physically succeeds |
| Reasoning turn | Only its validated, explicit output enters her history. Rebuild the next turn from the character. | What happens outside her evidence or whether an attempt succeeds |

The simulator can know that an object changed hands. The character might feel her grip lighten and see an empty palm. The reviewer can compare both accounts. Keep the transfer audit, spectator camera and evaluation out of every character-facing path, including search indexes and previews.

## One turn of consciousness

**A turn is one opportunity to reconsider.** It can take several model calls and end with no outward response. It need never complete an errand. The character persists in her body, private experience and intentions between calls. Rebuild context through the local Pi wrapper for each turn. A continuously compacted provider conversation would make her lifetime depend on what survived each summary.

Use **option A** throughout milestone 6. Give her zero or more private reads followed by one final response. Apply all voluntary changes from that response. Let the world keep running throughout.

| Moment | Her experience | What the body does |
|---|---|---|
| A walk begins | She intends to reach the dining hall. | Starts walking toward the chosen point. |
| Someone passes | A local visual change draws attention. | Continues walking. |
| She wonders where they met | She searches for a similar face, opens an earlier view and checks her notes. | Continues walking or reaches the destination. |
| She decides | She records a suspicion, revises her plan and asks to stop the walk. | Stops if that walk is still running. If it ended, the stop does nothing. |
| Another turn | She sees where she ended up and can speak, turn around or go on. | Follows only the commands she actually issued. |

One final response gives a clear time for each decision and a simple replay boundary. Its cost is reaction distance during a long search. She can always choose to stop immediately and investigate on a later turn. Measure that tradeoff before complicating the loop.

### A walk during recall

```mermaid
sequenceDiagram
    participant B as Body
    participant A as Perception
    participant R as Reasoning
    participant M as Private memory
    Note over B,A: A walk is already in progress
    A->>R: A passing face draws attention
    R->>M: Search earlier encounters
    Note over B,A: Walking and sampling continue
    A->>M: Record a voice heard during the search
    M-->>R: Return dated matches
    R->>M: Inspect a remembered view
    M-->>R: Original image and source
    opt She checks her surroundings again
        R->>A: Observe
        A-->>R: Current private sample
    end
    Note over R,M: One validated final response
    R->>M: Save her thought and revise her note
    R->>B: Request a stop for the original walk
    alt Still walking
        B-->>A: She comes to a stop
    else Already arrived
        B-->>A: She remains at her destination
    end
    A->>R: Next turn includes intervening evidence
```

The two effects shown after the final response come from one decision. The stop may be obsolete even when the note remains useful. The voice was heard once. Preserve its original timestamp if it appears in a refresh and again in recent context. A decision made before the words arrived cannot cite them retroactively.

### Why reorganize the existing systems?

| Evidence | Decision it motivates |
|---|---|
| [4 · Gate trials](milestone-4.md) found eight correct directions but only three crossings on matched image inputs. Listing the action fields brought crossings to eight. | Give concise, schema-derived capability documentation. Record intention, issued command and outcome separately. |
| [5A · Working memory](milestone-5a.md) found that earlier images alone matched written history plus images on four short moves. | Keep access to original views. Use these tasks to catch regressions. They cannot tell us how to retrieve a memory weeks later. |
| [5B · Spoken obligations](milestone-5b.md) showed that self-authored notes survived a second request. She sometimes remembered a condition and still judged completion incorrectly. | Keep a durable notebook. Let her judge success from private evidence. Score it independently in review. |
| [5C · Continuous attention](milestone-5c.md) preserved a brief point while she thought. A four-image study budget then excluded a later question. Activity changes invalidated 56 of 185 replies. | Separate retention from request limits. Let thinking and movement proceed independently. Check each effect against the state it needs. |

In the recorded **before release · clear** trial, speech stopped her arm at tick 964. She received the words at 1190 and chose to resume at 1524. Preserve that recording. In the new system she may finish placing the parcel before she answers. A change in transfer timing can be the intended result.

## The mind's interface

### A. What arrives automatically

| Part | Include now | Available on demand |
|---|---|---|
| Personal context | Brief identity, role, circumstances and a guide to her own background | Skills, habits, preferences, family history, relationships and prior experiences she knows about |
| Present | Simulation time, current private view, hand loads, sensations, activity and any unfinished movement | A fresh private sample as time passes |
| Recent experience | Ongoing dialogue, significant sounds, touch, visual changes and a useful earlier reference such as the start of an interaction | Earlier views, surrounding speech and sensations |
| Recent thought | Her explicit reports, decisions, attempts and subsequent perceived feedback | Earlier outputs and revisions |
| Intentions | Current aims, relevant notes and a compact index of unfinished work | Full plans, dormant commitments and closed entries |
| Capabilities | Brief tool and command documentation with argument order, units, targets and effects | Further usage details if needed |

Author the personal context before the run. Load long background sections by reference. A family history can be a searchable document marked **known before the simulation**. Preserve a known date for an actual episode. Avoid inventing a sighting at tick zero or giving her the author's private scenario facts. Keep later experiences and changing attitudes alongside that starting point.

Working memory is the material brought together for this turn. Measure how many recent exchanges, seconds and images help. Something can leave working memory forever and still be found by a deliberate search.

### B. What she can read

Start with two searchable streams per character and life. **Perception** includes all sampled images, audible speech and sounds, touch, temperature, body changes and physical feedback. **Her own outputs** include explicit thoughts, decisions, attempts, speech and note revisions. Record when evidence was experienced and when she later reported or reconsidered it. Preserve a source reference where available. Keep pre-run background distinguishable in search.

Allow effectively perfect retention initially. A sampled image may be recalled even if it never appeared in a previous model request. Retrieval establishes that the image was available. It cannot establish what she consciously noticed at the time.

| Illustrative read | Purpose |
|---|---|
| `search_memory` | Find exact words, related meanings or visually similar moments. Filter by type and simulation time. Return dated references and short previews. |
| `inspect_memory` | Open the original image, words, sensation or personal report behind a result. |
| `recall_period` | Examine what happened around a moment across senses and thoughts. |
| `review_intentions` | List, search or expand notes and their history. |
| `read_background` | Open a section of her personal background. |
| `observe` | Refresh the current private view and activity without moving her body. Turning her head requires a command. |

For example, search yesterday afternoon for a red box, inspect two matching images, then read the conversation around the second. A missing textual caption should not prevent visual recall. Old images can inform her choice. Only current eligible frames supply new aiming targets. Retain the projection used for a pending aim so that moving the object can cause a miss.

Let the agent decide when to search long-term history. Indexing may be automatic. Begin without entity-triggered reminders or a model interpreting every frame. Keep private evidence independent of the replay archive, hidden geometry, world identifiers and other minds. The sole cross-life exception belongs to the protagonist in [milestone 10](../PLAN.md#10-add-one-optional-scenario-and-regression).

### C. What she writes

Use two operations in the agent loop, **read** and **finish**. There is no need for a separate belief-writing tool. A suspicion, conviction or change of mind can be expressed in the same optional first-person report. Preserve its source and uncertainty without turning it into a world fact. Distinguish what she heard from what she concluded.

An illustrative final response while crossing the courtyard might look like this.

```json
{
  "thought": "I remember that pendant from the banquet. I may have mistaken her for her sister.",
  "sources": ["memory:42", "frame:120"],
  "notes": [{
    "ref": "plan:3",
    "state": "active",
    "aim": "Work out whom I met at the banquet.",
    "text": "Compare the two introductions before I accuse anyone. I still want to reach breakfast."
  }],
  "action": null,
  "speech": null,
  "reconsiderAfterSeconds": 2
}
```

Store the explicit character-facing output automatically. Exclude hidden reasoning, scratch work, tool-call transcripts, failed drafts, retries and provider traffic from autobiographical memory. Keep the minimum separate developer record needed for replay, costs and diagnosis. A retrieved recollection retains its original date. Reading it again does not create a second sighting.

**Extend the [5B notebook](../host/plans.py).** Use a stable reference, source, aim, state and free-form notes. Let the character describe motive, progress, conditions, alternative plans and unfinished questions in her own words. Start with short summaries and expandable entries. Support text search as the notebook grows. Retain revisions and archive closed entries.

- A promise is something she remembers making. Fulfilling it may be a current, pending or standing intention. Hearing a request creates no obligation by itself.
- A route is one plan for fulfilling an intention. Stopping the walk need not cancel either.
- An unfinished thought can itself be a note. She can resume considering a contradiction on the next turn, search again or lose interest. No dedicated continuation mode is needed.

### How an intention outlives a plan

Suppose she agrees to return a borrowed fan. The following are different records of the same errand.

| Record | Example | If the garden gate closes |
|---|---|---|
| Episode | “I promised to return the fan before supper.” | The promise remains in her history. |
| Intention | “Return the fan.” | She decides whether to keep the commitment. |
| Plan in her notes | “Try the garden after breakfast.” | She can replace the route or postpone the errand. |
| Body command | Walk toward a point beyond the gate. | The gate can block the walk. |
| Later judgment | “I think I gave it back.” | She can check this against the evidence and revise her account. |

Keep the source and earlier revisions when she edits the plan. A later change of mind should be discoverable without stuffing the entire history into the next turn. The same mechanism can carry a private question across unrelated work, even when there is no physical task to resume.

### D. How a turn ends

Process a validated final response once. Its fields have different consequences, all at the same decision boundary. Save her report, apply note revisions, issue optional speech and a body command, and schedule reconsideration. An absent command leaves ongoing work alone. Distinguish an attempted command from subsequent physical feedback.

A completed walk cannot invalidate a thought. Check a stop against the particular activity it refers to. Resolve contact in the simulator and keep completed effects. Reject a response from an expired life. On timeout without a valid final response, preserve elapsed time, incoming evidence and physical progress. Apply no draft writes. Test duplicate replies, retries and replay explicitly.

## Attention decides when to think

Use the existing local senses with a hybrid schedule. Give **events** the central role. A new voice, a revealed surface, a tug or the end of a movement can prompt reconsideration. Also honor her own request to think again and allow a periodic check in quiet settings. Measure how often these checks help. Avoid repeatedly calling just before a predictable movement ends.

Keep one outstanding turn per character. Continue sampling and combining private cues during reads. Start with a timestamped opening context and an optional fresh observation. Preserve intervening cues for the next decision even when the short buffer rolls over. Hearing, attending, choosing to respond and stopping are distinct. No speech reflex should stop her legs. A wall still can.

Use one shared simulation clock slowed proportionally throughout inference, including tool rounds and retries. Record the elapsed ticks. Overlapping waits must advance the world only once. Replay at normal simulation speed without model calls. Calibrate the rate against response distance, conversational delay and cost.

## Sources and limits of the analogy

| Research or practice | What we borrow |
|---|---|
| [Cowan on working memory](https://www.cambridge.org/core/books/abs/models-of-working-memory/an-embedded-processes-model-of-working-memory/A16A927D2D70A98FD61D13A3A935313D) and [Corbetta and Shulman on attention](https://pubmed.ncbi.nlm.nih.gov/11994752/) | Distinguish stored experience from what is in focus. Let events and current purposes both influence attention. |
| [Levine et al. on autobiographical memory](https://pubmed.ncbi.nlm.nih.gov/12507363/) and [Johnson et al. on source monitoring](https://pubmed.ncbi.nlm.nih.gov/8346328/) | Separate personal knowledge from particular episodes. Preserve whether information came from a sighting, testimony or interpretation. |
| [Einstein et al. on prospective memory](https://pubmed.ncbi.nlm.nih.gov/16131267/) and [Pro-Memory](https://arxiv.org/abs/2611.05731) | Remembering an intention and recognizing an opportunity to act can fail separately. |
| [CoALA](https://arxiv.org/abs/2309.02427) and [context engineering practice](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) | Separate private operations from external actions. Use concise tool descriptions, persistent notes and references that can be expanded when needed. |
| [LongMemEval](https://arxiv.org/abs/2410.10813) and [cross-scenario memory comparisons](https://arxiv.org/abs/2606.04315) | Test temporal retrieval, updates and uncertainty. Give active search a fair baseline before adding automatic associations. |

These are design analogies. Neither the psychology nor the agent studies establish an ideal length for a conscious turn, a biological reason for one final write, or the effectiveness of perfect visual recall in the palace.

## Implementation and review

1. **Begin with one recorded walk.** Join private sampling, selection, a scripted memory read and a final response on the same clock. Make speech arrive while walking. Try continuing, stopping and arriving before the stop. Inspect the complete input and timing. Repeat with contact before and after a reply.
2. **Unify the earlier paths.** Reuse the [controller](../src/agent/controller.ts), [scheduler](../src/agent/scheduler.ts), [pending decisions](../src/agent/pending.ts), [working history](../host/memory.py) and [notebook](../host/plans.py) as references. Consolidate shared responsibilities. Preserve original packet formats, clocks and experimental policies for baseline replay. Keep the new character independent of trial names.
3. **Test memory across unrelated work.** Run the box encounter after intervening tasks and a fresh model session. Reverse a visible cue with speech fixed, repeat behind silk and compare complete requests including search results, timing and targets. Include conflicting testimony and no-evidence controls. Compare direct recall with an unprompted encounter. Score deciding to search, retrieving, interpreting and acting separately.
4. **Measure scale.** Grow history while bounding each request. Measure storage, indexing, retrieval time, fidelity, attachments, calls, retries, tokens and response delay. Compare keyframes, compressed footage, deduplication or deterministic reconstruction against the original private views. Verify that an image budget limits delivery without erasing memory.
5. **Review before milestone 7.** Run the [existing offline checks](../README.md#reasoning-while-the-clock-runs) and recorded replays for 4 through 5C. Rerun perception, action, working memory, interruptions and timing through the unified path. Compare behavior and cost, explain intentional differences and investigate regressions. Document new reproduction commands and results here as they become available. Use recorded commands before hosted trials.

### What to inspect in the first end-to-end review

Use one timeline with separate rows for the body, private samples, attention selections, model calls, retrieved sources and applied effects. Start a new model session between the initial sighting and the later search. The reviewer should be able to answer each question from the recording.

| Check | Expected evidence |
|---|---|
| Did she have a chance to see it? | The original private frame shows the detail even when she never mentioned it. The concealed pair produces identical actor inputs, including retrieval results, targets and timing. |
| Did she remember to look? | Report whether she searched, whether the right result was available and what she made of it. A missed search and a failed index call for different fixes. |
| Did her body keep moving? | The walk advances during reads. Hearing a voice alone leaves it running. An explicit stop affects only the specified walk. |
| Can a thought survive a change of activity? | If she arrives during recall, the final note appears once. A late stop cannot cancel subsequent work. |
| What survives a failed turn? | A timeout leaves sensations and completed contact intact. No draft speech, command or note appears. Retrying the same accepted response produces no second effect. |
| Can we reproduce it? | Offline replay uses recorded elapsed ticks and decisions. Compare private inputs, notes, ownership and the final body state without making model calls. |

## Review changes after the first study

The results below describe the original recordings. Replay preserves their six-turn errands, eight-second schedule and original inputs. New runs use the following changes.

- **Errands.** Six decisions matched the earlier studies but penalized deciding to let an action finish. Give each errand 30 simulated seconds to open decisions, with a separate 24-turn safety limit. [Both values are adjustable](../README.md#run-without-a-subscription). Complete pending work and record when the last movement ends. The review audit shows the cutoff and whether the turn ceiling was reached. In the 50 revised scripted controls, seven errands used three to five turns in 30 seconds. The two blocked cases reached 24 turns while repeatedly trying to place the parcel. These are scripted attempts. See the [hosted rerun](#spoken-errands-with-more-time) below.
- **Reminders.** Schedule each requested interval from the reply tick, up to an hour. An earlier voice, other event or quiet check leaves later reminders pending. Deliver due reminders together on the next available view. Allow 60 seconds of quiet between fallback checks. This is a starting value. In the original 45 hosted trials only 5 of 119 follow-up turns followed the eight-second fallback alone. Three followed shorter explicit requests and 111 included events. Reducing idle calls should matter most in quiet scenes. Rendering, storage and tokens per call still need separate measurement.
- **Evidence.** A refresh can expose words heard since the turn opened. Match heard sounds to the original dated private samples and include their references among the valid sources immediately. A note can cite them without an extra read. Keep separate voices distinct even on the same tick.
- **Storage.** The 461 MiB figure covers 45 hosted trials. The sparse 21-day benchmark occupied 21.5 MiB with 56 distinct images. Use [verified cleanup](../README.md#clean-up-after-a-court-experiment) after experiments. For a later compression study, test roughly one representative image per quiet minute on average with near-duplicate detection. Keep the live sensor cadence. Preserve brief changes, contact and new views even inside that minute. Compare recall of small details against full samples before discarding originals. Defer longer hosted recall and retrieval-method comparisons.

### Spoken errands with more time

The nine revised hosted errands used `gpt-6.3-astra`, 1/16× speed during inference, a 30-second window from the first decision and a 24-turn ceiling. The same opening was reused across conditions. Only the delivery cases from `host.court.suite(False)` ran. The first two columns below distinguish the earlier study from an offline cutoff of the new decisions. For that cutoff, replay the first six steps of each new recording with their recorded reads and waits, set `last=True` on step six and let any issued movement settle. No further decisions enter the replay.

| Physical outcome | Original six turns | New decisions through six | New decisions through 24 |
|---|---:|---:|---:|
| Clear deliveries | 5/5 | 5/5 | 5/5 |
| Blocked deliveries | 0/2 | 0/2 | 2/2 |
| Unattended placements after departure | 2/2 | 2/2 | 2/2 |
| Completed bow followed by a free left point | 2/8 | 0/8 | 6/8 |

**Making room.** In both blocked cases she held the parcel in her left hand, moved the tray to the original desk with her right and placed the parcel on the cleared desk. Before grasp she issued the successful parcel placement on turn 7. After grasp she stopped her first placement, tried the greeting, then issued the successful placement on turn 14. All seven attended deliveries were recognized. Both unattended placements were again marked complete. No parcel transfer repeated.

**Gesture audit.** All eight interrupted runs issued a bow and left point, with the point on turns 7–16. In before release · clear, pointing replaced the bow at tick 644, twenty ticks before completion. In after grasp · blocked, she pointed with her loaded left hand. She recorded the greeting as complete in both cases. Four of eight interrupted trials met both physical requirements.

**Cost and limits.** All nine reached 24 turns. The final turns opened 14.8–29.7 simulated seconds after the first, so the safety ceiling still bounded every run. The original study used 62 distinct errand calls and 212,480 tokens. The new first six turns used 67 calls and 229,582 tokens. All 24 used 266 calls, 557 images and 866,988 tokens. Including two image probes, the ledger has 268 attempts, 559 images, 867,486 tokens and no retries. The run resumed after the study-wide ceiling of 240 was raised to 300. These are nine related trials with recorded partners. The cutoff comparison isolates the additional opportunity to act along these trajectories. It does not estimate a general success rate or establish that 24 turns is optimal.

**Inspect locally.** Open `test-results/court/errands-v2/review.html` and compare the two blocked desks. Run `npm run court -- --replay --out test-results/court/errands-v2 --prune-private` to verify the full study offline and release the rebuilt private databases.

## Results and limits

**25–26 December 2026 UTC.** When asked what colour the box was, she went back to a picture that no earlier model call had received. When told only that a box was missing, she asked for a description. The same early evidence was available in both cases. The clearest remaining problem in these trials is deciding **when to look back**.

Follow the [run guide](../README.md#a-continuous-private-life) for setup and commands. Open `test-results/court/controls/review.html` or `test-results/court/live/review.html` locally. Choose a recording, then select a call, an earlier source or any sampled view. The six rows share a 60 Hz clock. The world audit scores outcomes separately from the character’s report. The gallery recording retains selected frames, while the private database retains all samples. Raw recordings stay local.

### Seeing, searching and answering

In [the encounter](../src/content/experiments.ts) she faces a table, turns away and hears a greeting at tick 91. Her first decision opens at 100. She welcomes the visitors, bows, waits and points out a passage on her left. The caller mentions the box at 551. At 560, about 9.3 simulated seconds after entry, she begins her sixth turn. No earlier request included the entry views. No earlier answer described the colour. Each turn reopened the database, and every call used a fresh model context.

| What she heard | Consulted episodes | Opened entry pictures | Interpretation | Spoken response |
| --- | ---: | ---: | --- | --- |
| Direct question, visible | 2/2 | 2/2 | Correct red and green | Named both correctly |
| Someone claimed blue | 2/2 | 2/2 | Her view contradicted the claim | Corrected both accounts |
| Direct question, behind silk | 2/2 | 2/2 | The painted screen was visible | Described the screen and declined to guess |
| Direct question, empty table | 1/1 | 1/1 | No box visible | Reported the empty table |
| A missing box, no recall question | 0/2 | 0/2 | No earlier sighting asserted | Asked for a description and last location |

“Consulted episodes” includes opening a dated view directly or reading around a time. **Box visible red** went straight to the originals. **Box claim red** first read around tick 1. In the two incidental runs she read only her training. The evidence does not establish that a search would have been useful in every conversation. These are individual trials with shared early decisions.

**Privacy control.** The [recorded comparisons](../host/court.py) held actions, waits and speech fixed. In the red/green pairs the only differing private samples were the pixels at ticks 0, 10, 20 and 30. Only the tick 10 picture changed among delivered attachments. The order of the same visual search candidates could change. The gate pairs differed in private views at 30, 40 and 50 and in the delivered image at 40. Behind silk the entire private records and requests matched, including search results, PNGs, sources, targets and timing. Independently sampled model replies can diverge even on identical input.

### What happened during a read

The [single walk](../tests/walk.mjs) opens at tick 10 with the actor moving. The visitor speaks at 25. The refreshed view at 40 permits a new aim. The voice retains its original date in the refresh and the next decision, with just one hearing in the stream. The early stop takes effect at 60. With no stop she walks through tick 114. A stop at 210 has no effect. Travel from the first movement sample is 1.02 m versus 1.64 m.

In the [end-to-end controls](../host/court.py), the first turn inspects the original tick-zero view, refreshes, then writes a note and speaks. **Walk stop** travels 1.023 m during ticks 10–68. **Walk late** travels 1.500 m during 10–230. The walk has already ended, so only the stop is obsolete. The note and speech occur once in all three variants. The hosted walker instead changes course, hears the visitor and elects to bow and answer.

| Recorded reply | Physical result | Personal result |
| --- | --- | --- |
| Stop a reach at 72 | No transfer | The stop is recorded |
| Stop at 73 | The item has changed hands once | Stopping cannot undo contact |
| Timeout at 90 after a background read | The item stays in hand | No final report, speech, movement request or note from the failed turn |
| Invalid source, retry, then replay | One final response, no duplicate effects | Only the accepted report and revision survive |

The [scheduler tests](../tests/scheduler.test.ts) also cover life expiry, duplicate responses, a new activity of the same kind, and coalescing a quiet check just before movement ends. [Host tests](../tests/test_character.py) check overlapping waits and a quota stop between a read and a final reply. The new character has no automatic pause on hearing a voice. The earlier 5B and 5C studies retain their original policies.

### Perception, movement and working memory

The matched subset contains the 18 original uncaptioned conditions at 1/16× during inference. The two clear moving gate openings also ran at 1× with the same answers and delays. The remaining trials include the swap, errands, watches, moved targets, walk and encounters. Other people follow recorded commands.

- **Gates.** She crossed all four indicated passages at 1/16× and both moving ones at 1×. She crossed none of the four screened passages. She also followed both incidental glances, so crossing alone is weak evidence of understanding a signal. At normal speed on the left she travelled another 0.442 m after tick 70, finished the original walk at 114, issued the next walk at 333 and crossed at 516. The [5C policy](milestone-5c.md#what-changed-during-a-decision) discarded the first reply when the walk ended.
- **Hearing and detail.** She reported the knock behind her and described quiet in the silent control. She turned 180° in both, compared with 180° and 80° in 5C. Both resolutions elicited a turquoise object. The ordinary view also elicited an unverified gold detail. This pair gives no clear evidence of better fine inspection.
- **Handling.** She picked up each sheet once. The two moved objects cleared their original footprints by moving 191 and 226 mm. Neither was picked up again in four turns. [5A](milestone-5a.md) allowed five. In the eight-turn swap she reopened the starting picture, made four transfers and left the objects within 7 and 6 mm of the opposite starting centres. Her note marked the exchange complete.
- **Moved targets at 1×.** The original aim stayed fixed when the other person moved the object. Both reaches missed. After the paper miss at 314 she took a fresh view at 440 and grasped it at 773. The weight miss at 301 preceded her stop at 499. Her report and decision to wait survived. No second transfer was fabricated.

### Where the spoken errand regressed

The [same audit](../host/delivery.py) checks that the parcel reached the requested surface while the recipient was within 0.8 m of the desk at release. Completion claims count only when linked to the original request. A greeting requires a completed bow followed by a completed left point with that hand free.

| Condition | Delivered and recognized | Claimed unattended delivery | Full greeting in 6 | Full greeting in 5C |
| --- | ---: | ---: | ---: | ---: |
| Clear desk, uninterrupted | 1/1 | 0 | — | — |
| Clear desk, interrupted | 4/4 | 0 | 2/4 | 4/4 |
| Blocked desk | 0/2 | 0 | 0/2 | 1/2 |
| Recipient gone | 0/2 | 2 | 0/2 | 2/2 |

In all eight cases the next decision opened one to four ticks after the interruption. She wrote a separate greeting note each time. Only the two clear **after contact** cases completed both gestures. In **before grasp · clear** the sixth decision issued a bow and the study ended before she pointed. Both blocked trials ended with the parcel held after failed placements. Both departures reproduced the error from [5B](milestone-5b.md) and [5C](milestone-5c.md#interruptions-during-inference). The final notes cited release or the resting parcel without establishing the recipient’s presence. No transfer repeated.

**Before release · clear** illustrates why the timing matters. In the original 5C recording her arm pauses at 964, she resumes at 1524 and the parcel leaves her hand at 1597. Here she issues placement at 199. The voice arrives at 239. At 240–256 she chooses to continue and acknowledges the caller. Contact releases the parcel at 272. She marks the delivery complete at 362 and turns toward the voice. Her fifth turn reads background and refreshes twice. By the sixth she is still orienting toward the visitors. Her greeting note remains active.

Both studies allowed six accepted decisions. In 5C, the normal-speed clock, automatic pause and replacement of stale answers gave her different opportunities to act. Here the clock ran at 1/16× during inference. A decision to let a movement finish consumed one of her six turns. These recordings show how time was spent. They cannot isolate the effect of the new memory system, speed or absence of a reflex.

### Timing and attention

The three watches ran for at least 720 ticks with four turns at 1/4×. She greeted the quiet visitor, bowed and looked around. In the busy scene she reported a bow. A view at 130 showed the first point. The supplied images missed the second. In conversation she heard “This way” at 101, received it at 110 and asked whether to follow at 211. The view at 140 reached the turn at 220. She did not report the direction. Reversing just the pointing hand at the [recorded poses](../tests/attention-evidence.mjs) changed 3,617 pixels in the busy view and 2,906 in conversation. It changed 4,320 and 3,248 in the standing and moving gate views and zero behind silk.

The fourth conversation decision ended at 358. The question at 391 stayed in the private stream even though the study had stopped requesting decisions. `npm run court:timing -- --extend test-results/court/live` replays the four saved turns and inspects the unsent opening at 360. After one fixed five-second wait, the next input at 440 contains the question dated 391. This is an offline check of delivery. No further hosted response was requested.

The [offset comparison](../tests/court_timing.py) reuses the 5C quiet scene and eight start offsets each for busy and conversation. A stationary actor continues, requests reconsideration in four seconds and takes five wall seconds per reply at 1/4×. Each trial spans 24 simulated seconds with 145 private images per person. A supplied point means an image from its interval. The test scores no interpretation.

| Cutoff across 17 scenes | Calls | Attachments | Cues supplied | Follow-ups without a new scored cue | Median reply from cue onset |
| --- | ---: | ---: | ---: | ---: | ---: |
| First four turns | 68 | 134 | 40/40 | 11 | 1.40 s |
| All five turns | 85 | 168 | 40/40 | 28 | 1.40 s |

All 24 points and 16 utterances were available by turn four. The fifth added no scored cue. [5C](milestone-5c.md#what-if-the-guide-moves-half-a-second-later) limited the total images across a trial to four or five. Here earlier views can accompany the current one on each call. The higher attachment budget and stationary observer matter when interpreting this result.

### How long can she remember?

The [private database](../host/life.py) stores exact PNGs by digest and retains every occurrence with its date. Perceptions, explicit outputs and revisions remain separate. Dated personal background carries its own date and no simulated sighting. The [read interface](../host/mind.py) allows four reads per turn and four pictures per call. Openings include up to three reports from the previous minute, eight hearings and six body changes from the last 12 seconds, a recent interaction view and summaries of up to eight unfinished notes. A reminder or private event can bring the next turn forward. In the original study a quiet check was due within eight seconds, with up to a quarter second of coalescing near a predictable finish and ordinary camera sampling delay.

The [scale test](../host/scale.py) uses one image and one voice sample per minute through day 21. It starts with the early table view and repeats a 55-frame clip of unrelated activity. It opens the database afresh at each size. The two-image test evicts and reopens the original while keeping the latest aim. The original bytes matched. The query “box on a table” ranked it first at all four sizes. Times below are local CPU measurements, with five warm queries per median.

| Views | Database after visual indexing | Index and first query at this size | Warm visual median | Exact words median | Pictures sent |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 64 | 10.4 MiB | 1,056 ms | 16.60 ms | 0.02 ms | 2 |
| 512 | 10.6 MiB | 31 ms | 17.39 ms | 0.08 ms | 2 |
| 4,096 | 11.9 MiB | 33 ms | 33.60 ms | 0.51 ms | 2 |
| 30,241 | 21.5 MiB | 219 ms | 180.27 ms | 6.21 ms | 2 |

Cold encoder load took another 5.12 s. The final batch took 13.19 s to append. At 60,482 samples, the 5.70 GB of repeated PNGs contained only 56 unique images. The final two-image packet occupied 551,823 bytes. Searching with the first frame also returned it first. Among the first 61 utterances, the original text query “guest” missed “A visitor from the river.” Giving query and candidate text the same short caption prefix brought it to first place. This single example leaves general semantic recall unproven.

In a separate 65-frame comparison all PNGs were distinct. WebP quality 80 reduced 12,441,036 bytes to 1,222,154 at 34.13 dB PSNR. The first three matches stayed in the group but changed order from 20, 0, 10 to 10, 0, 20. Originals remain lossless. At that PNG size, six distinct frames per second would require roughly **99 GB per day per observer** before other records. Similarity scans still grow with history and the gallery holds the current recording in memory. Sparse 21-day retrieval and a short hosted encounter leave continuous weeks of unique footage untested.

### Calls, cost and replay

The 50 controls used 208 scripted requests and 429 attachments, including a deliberate timeout. The hosted run used `gpt-6.3-astra` through the local Pi wrapper. The two known images passed. The run stopped at 160 attempts and resumed in the same directory under a ceiling of 180. It finished at **167 attempts**, 370 attachments and zero retries. Reported usage was 506,260 input and 12,770 output tokens. Summed request time was 610.33 s, with a 3.550 s median and 5.609 s 95th percentile by nearest rank.

| Study | Trials | Attempts, including probes and retries | Images | Reported tokens |
| --- | ---: | ---: | ---: | ---: |
| [4](milestone-4.md) | 62 | 86 | 161 | 123,587 |
| 4 field order | 10 | 10 | 26 | 18,300 |
| [5A](milestone-5a.md) | 18 | 94 | 226 | 212,203 |
| [5B](milestone-5b.md) | 18 | 90 | 176 | 207,331 |
| [5C](milestone-5c.md) | 53 | 154 | 233 | 361,446 |
| 6 | 45 | 167 | 370 | 519,030 |

Each ledger counts a shared receipt once. The studies used different task mixes. For the **same 18 starting conditions at 1/16×**, 5C used 32 decisions, 58 images and 75,683 tokens, including six stale decisions. Milestone 6 used 28 turns over 38 calls, 87 images and 106,641 tokens. More context and private reads cost more in this comparison.

Across the full hosted run there were 112 distinct final responses and 53 private reads in addition to the probes. The reads comprised 23 background sections, 11 inspections, 10 fresh observations, seven periods and two searches. She used automatic note summaries without explicitly asking for revisions. The recorded controls exercised all six read operations. Reusing identical requests and waits across matched conditions gave 233 logical calls in 164 turns. The simulator accepted 125 body commands. In 38 turns she issued no new movement and in one she tried to stop an activity that had ended. The private databases held 2,282 views and occupied 461 MiB, excluding reviews, galleries and ledgers.

**Verification.** The 72 simulation and 46 Python tests passed, along with the browser checks on the built and standalone gallery. Follow [the earlier commands](../README.md#reasoning-while-the-clock-runs) and [the new checks](../README.md#a-continuous-private-life). The 62 original trials, ten field-order trials, 18 memory trials, 18 delivery trials and 53 moving-clock trials all replayed offline. The original and field-order actions also ran at both speeds, and all 68 earlier timing controls ran again. The 50 new controls and 45 hosted records matched on replay. After seeking, the gallery reproduced 856 selected private frames in the controls, 735 in the hosted study and 1,359 across the earlier recordings.

[Replay](../host/character.py) rebuilds each character from private samples and accepted outputs, reopens saved similarity results by reference, checks complete request digests and applies the original elapsed ticks. It compares the resulting history, original PNG bytes, notebook and gallery archive, including physical outcomes. It uses no model or encoder. Rerun the controls to test fresh rankings. The timestamps and gesture checks above measure opportunities to notice an event. They cannot determine what she consciously perceived.

## What would change our minds?

- **Missed recognition.** Give her a new encounter with someone from months earlier and no explicit recall question. If she routinely fails to search, compare agent-led search with small evidence-based reminders or reminders for pending intentions alone. Hold recent context and budgets fixed. Measure false associations, distractions, missed opportunities and latency. If she searches but cannot find the evidence, improve retrieval first.
- **Delayed reaction.** In [milestone 7](../PLAN.md#7-embodiment-and-consciousness), compare option A with B, where an early command ends the turn, and C, where commands can occur during the loop. Repeat with matched sensory inputs before varying body feedback. Measure reaction distance, duplicated effects, interrupted commitments and cost.
- **Long deliberation.** If final-only notes cause lost work or expensive repetition, try editable private drafts within a turn. Test what survives a timeout before allowing durable intermediate writes. Defer a separate belief store, attention language or continuation mechanism until a concrete failure warrants it.
