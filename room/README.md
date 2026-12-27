# Direct control in the gallery

In this run Codex operated a single resident from an interactive terminal. The same session designed the room and chose the route, so this was an informed trial. The [skills](skills.js) ran in a separate offline Chromium context. Each invocation received the request, first-person pixels, tick, hand loads, activity, touch and local sound. It could return one movement. The operator still had repository access. Use trusted local skills.

## Try it

After the [Node and Chromium setup](../README.md#local-development-and-verification), run `node scripts/inhabit.mjs` in the repository root. This starts a fresh take, replacing the local recording. Use `node scripts/inhabit.mjs --resume` to restore it instead. Open `test-results/room/eye.png` after each line. The terminal prints sensations and the chosen movement. Type `quit` to close the session.

Each line is one JSON object. Walk in metres to the right and forward. Turn right in degrees or set a downward gaze in degrees. A pixel counts from the upper left of the current picture.

```jsonl
{"skill":"pick"}
{"walk":[1.36,2.55]}
{"walk":[0,1.57]}
{"turn":-142}
{"skill":"near"}
{"pitch":54}
{"turn":-24}
{"skill":"pick"}
```

These are the choices from the first session. Edit `room/skills.js` between lines to try another strategy. A skill can also return a direct command like `{"use":"reach","hand":"left","pixel":[370,250]}`. The other pixel actions are place, open, close and approach. Approach takes a gap in metres. Only the simulator can convert an image point to a visible surface and decide whether contact happens.

## What happened

The red patch detector picked a distant pixel. The right hand came back empty. Codex walked around the table and used the same detector to approach from the far side. The target dropped out of view. Looking down and turning brought it back. Codex revised the skill to choose a hand by image half. The left hand took the load at tick 765, 12.75 simulated seconds after starting.

The world runs at 60 ticks per second through each command and another 24 settling ticks, then pauses for the operator. The rig handles joint motion and the existing navigator routes to requested points. The table, low wall and stool are fixed. Lattice panels are closed. The rope is a single coiled load. The fruit and rope have box contact bounds. No climbing, rope deformation or balance training took place.

## Verify and replay

- `npm test` checks the [recorded commands](first.json), the failed reach, the single transfer and a restore just before contact.
- `node tests/room.mjs` repeats the decisions with fresh eye images. It also compares a visible red and blue block, then checks complete input equality behind a screen.
- `node scripts/room-film.mjs` renders the original commands to `test-results/room/apple.mp4` with ffmpeg. Use `--stills` for sampled frames. Intermediate views are rendered during replay. The operator saw the paused views only.

The local take stores resolved motor commands for replay. Skills receive no recording or spectator view. There are no Pi requests or training updates.
