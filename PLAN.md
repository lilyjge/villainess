# The Crimson Sachet implementation plan

**Next up is milestone 2.** Give the consort and a stand-in maid separate senses in the existing gallery. Prove what each can learn before making a hosted model call.

[Project brief](https://chatgpt.com/space/page_ba98674736a88191b25773f36f8cdce4) · [Art and animation](https://chatgpt.com/space/page_3346e838e9e4819193a32babb4ae7063) · [Technology choices](https://chatgpt.com/space/page_6acaec8a2500819197a752e835381c40) · [Working instructions](AGENTS.md)

## 1. Consort and gallery · complete

The user approved the [reference sheets](references/README.md). Commit `74a122a` contains the [editable character](character/README.md), a playable [browser gallery](README.md) and eight portable motion clips. Run `npm test` and open the [offline gallery](output/protagonist/The-Crimson-Sachet.html) to check the baseline. Keep the rehearsal for art review.

[Current sight](src/core/senses.ts) checks four landmarks against head direction, distance, the screen, walls, columns and moon gate. Listen is a gesture. The extra performers test rendering. They have no independent social knowledge. The [demo controller](src/core/actor.ts) can take the consort straight to the stand even if she has never seen the pouch. Keep that shortcut out of the agent interface.

## 2. Who witnessed the planting?

Run a repeatable two-person scene with fixed commands and a simulated clock. Start the maid with the sachet. Vary the consort’s position, gaze and arrival time while the maid places it. Inspect the two private accounts beside the full event log. This is a test fixture. In the pilot either character can choose a different action.

### How an event becomes a memory

1. **World.** Start from the [gallery measurements](src/core/plan.ts), walking speed and contact times. Use one authoritative headless simulation for every room. Share geometry and timings with Three.js. Record actions, poses, speech and object transfers on the simulation clock.
2. **Sight.** Cast rays from each character’s eye height, accounting for head direction, range and field of view. Test the face, hands, object and contact point separately. A familiar face at the edge of the screen can identify a visitor while the planting remains hidden. Check visibility at the instant of contact, even during a walk or a pending decision.
3. **Hearing.** Emit sounds for actions that actually happen, such as a footfall, rustle or whisper. Use loudness, distance and barriers to distinguish silence, an approximate direction and intelligible words. Check voice recognition separately. A rustle through silk reveals no name, exact coordinates or object.
4. **Private evidence.** Record what this character saw, heard, was told or inferred, with time, place as known and source. Keep suspicions fallible. Remembering a previous life gives a lead to investigate. It cannot confirm the current location of a person or prop.
5. **Decision.** Give each character their own personality, goals, relationships, recent observations, relevant memories and actions they can attempt. Use local references for known targets. A character can investigate a sound or search a room. Recheck reach and ownership at contact. Report only failures the character can perceive.
6. **Observer.** Keep the full event log, camera and inspection panel separate from agent inputs. Show what each character knew at the selected instant. Replay recorded evidence and actions without calling a model.

**Example of a private observation.** The viewer can see the maid and the sachet on the other side of the screen. The consort hears repeated footfalls. A test controller should receive one observation for that sequence.

```json
{
  "action": "walking toward the chamber",
  "observations": [
    { "source": "heard", "sound": "footsteps", "direction": "near the screen" }
  ],
  "choices": ["continue", "turn toward the sound", "walk around the screen", "call out"]
}
```

The example shows the changing part of one character’s input. The model can also propose other valid actions. Keep sensing on the simulation clock and send compact changes when a decision is needed. This avoids sending rendered frames or asking the model to control each step.

### Acceptance tests

| What happens | What the consort can learn |
| --- | --- |
| She recognizes the maid and sees the hand, pouch and placement together. | She witnessed the maid place it. The bribe and motive remain private. |
| She sees the maid pass, then a screen hides the exchange. | She saw the maid nearby. Any accusation is an inference. |
| An opaque screen blocks the view but she hears fabric rustle. | She hears a rustle near the screen. She can turn or investigate. |
| She is out of sight and earshot. | No observation, new target or decision is triggered by the planting. |
| She enters later and finds the pouch. | She knows where she found it. Who put it there is still an open question. |
| A witness accuses the maid. | She remembers who made the claim and can question it. |
| The maid whispers at the gate. | At close range the consort may hear the words. Farther away she may hear a voice alone. |

**Check for leaks.** Repeat a run with identical sensory evidence and private history, changing only the hidden culprit. Compare the consort’s serialized decision inputs, available actions, target identifiers, failure messages and decision times. They must match. A blind request to take an unseen pouch must never reveal its location. Then let her step around the screen before contact and verify that the new evidence changes her account.

**Check physical consequences.** Interrupt a reach before contact, then have both actors reach simultaneously. An interruption preserves the owner and a contested transfer has one winner. Replay across contact. With the same commands and timing, headless, live and replay views must agree on witnesses and possession regardless of camera movement.

## 3. Connect two independent agents

The proposed pilot uses Python for the headless world and the Pi-based wrapper in `~/dev/openai-subscription-wrapper`, SQLite for saves and FastAPI events for the Three.js viewer. The current gallery runs in TypeScript. Reuse its measured layout and verify matching movement and contact with recorded fixtures before handing authority to another process. Keep a single source of world state.

After milestone 2 passes, verify one supported model action, then two concurrent decisions with different private clues. Request an action, optional speech, a brief intention and references to supporting memories. Validate responses and reject stale requests. Allow one pending decision per character. Others keep moving. Wake agents on a meaningful observation or completed task. Count retries and measure latency.

## 4. Animate the maid and verify the exchange

Follow the [character workflow](AGENTS.md#character-and-animation-workflow) with the maid’s own sheets. Compare a completed and interrupted handoff from both sides of the screen. Rewind across contact with inference disconnected. Check both hands, the pouch, possession and each witness’s memory. Benchmark the scene before expanding the cast.

## 5. Run the five-character conspiracy

A senior consort has bribed the maid, the inspector has a tip and the protagonist knows only that a search is coming. The Empress wants order. Put starting facts, relationships, goals and the dusk hearing in scenario data. Let agents choose tactics, testimony and alliances. The Empress can act only on what reaches her. A first-life victory is valid.

Expand the modular gallery into a small courtyard, chamber and hearing room. Watch live on the Mac, fly anywhere or follow anyone, and inspect intentions, relationships and memories while everyone continues off camera. Test the same world with the bribe and hearing removed.

## 6. Regression, continuation and delivery

On death restore the opening state, invalidate pending replies and carry forward only the consort’s own memories. Compare a choice with and without a remembered clue. Target 4–6 minutes per life at normal speed. Tune travel and pressure without forcing a verdict.

End on victory or pause at a configurable lifetime or request limit. Start with three lifetimes and 300 requests as adjustable estimates. Save and continue mid-action and at death. Reopen twice to check for duplicated transfers, memories or charges. Victory on the last allowed action counts.

Deliver a local launcher, headless runner, live viewer and a saved run with free-camera 3D replay. A viewer should be able to trace a changed choice to a clue from an earlier life. Reinforcement learning and model training stay out of scope.
