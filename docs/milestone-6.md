# Milestone 6 · A continuous private life

[Roadmap](../PLAN.md#6-a-continuous-private-life) · [Architecture](#character-architecture) · [Mind interface](#the-minds-interface) · [Attention](#attention-decides-when-to-think) · [Research](#sources-and-limits-of-the-analogy) · [Implementation and review](#implementation-and-review) · [Future experiments](#what-would-change-our-minds)

**Design agreed for a first implementation.** Milestone 6 absorbs the consolidation previously called 5D. The experiments through 5C are the evidence we have today. Everything below that describes the new character is a design or a test to run.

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

Let the agent decide when to search long-term history. Indexing may be automatic. Begin without entity-triggered reminders or a model interpreting every frame. Keep private evidence independent of the replay archive, hidden geometry, world identifiers and other minds. The sole cross-life exception belongs to the protagonist in milestone 9.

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

## What would change our minds?

- **Missed recognition.** Give her a new encounter with someone from months earlier and no explicit recall question. If she routinely fails to search, compare agent-led search with small evidence-based reminders or reminders for pending intentions alone. Hold recent context and budgets fixed. Measure false associations, distractions, missed opportunities and latency. If she searches but cannot find the evidence, improve retrieval first.
- **Delayed reaction.** In [7A](../PLAN.md#7a-explore-richer-control-and-awareness), compare option A with B, where an early command ends the turn, and C, where commands can occur during the loop. Repeat with matched sensory inputs before varying body feedback. Measure reaction distance, duplicated effects, interrupted commitments and cost.
- **Long deliberation.** If final-only notes cause lost work or expensive repetition, try editable private drafts within a turn. Test what survives a timeout before allowing durable intermediate writes. Defer a separate belief store, attention language or continuation mechanism until a concrete failure warrants it.
