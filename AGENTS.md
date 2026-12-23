# Working on the palace simulation

Read [PLAN.md](PLAN.md) for the world and [README.md](README.md) for the working gallery. When the user asks to execute the whole plan, resume at the first unfinished milestone and work through the pilot one milestone at a time, pausing for review at each milestone. A question about the plan leaves implementation pending. Respect any narrower scope or review stop the user sets.

## World and agent design

- Build for an ordinary day at court. The world must run with no story loaded. Keep named characters, props, conspiracies, deadlines and endings in optional content. Avoid plot-specific actions, prompt hints and branches in shared code.
- Aim for the freedom to attempt anything a person in the setting could try. Let agents invent tactics, speak freely and combine existing physical capabilities. Other characters choose how to respond. Social rules can be broken.
- Only the simulator resolves physical effects. Use shared properties such as size, reach and grip. Avoid model referees and special cases for a named prop. Test a new use with a different object and no scenario code.
- If a step is unsupported, preserve completed effects, log the missing capability for developers and let the actor replan. Keep implementation gaps out of character memories. Separate evidence, testimony, interpretation and private motives.
- Give each decision model real first-person images as well as local speech, sound cues and personal context. Use a separate sensor view with intact occluders. The spectator may move anywhere. A headless visual run renders offscreen. A graphics-free fixture can substitute recorded evidence.
- Exercise new capabilities outside the pilot. Change a visible cue with words fixed, then repeat with that cue hidden. Check the complete agent input, including images, action targets and timing. Start with the [two-gate example](docs/two-gates.html).

## Git and handoff

- Start with `git status --short --branch`, recent history and the staged and unstaged diffs. Preserve the user's changes, commits and existing assets.
- Use one branch per milestone. Create `codex/milestone-<number>` from `main` when starting a milestone, or switch back to its existing branch when resuming. Keep implementation and review fixes on that branch.
- Make small local commits for coherent, verified changes. Stage only your own changes, review the staged diff and run `git diff --cached --check`. Keep credentials, raw model traffic, local saves and transient renders out of Git.
- Check the working tree after each commit. Report the commit and what was tested. Push or rewrite history only on explicit request.
- When a milestone changes, update [PLAN.md](PLAN.md) with what works, a reproducible check and what remains. Keep one editor per source file when work is split across sessions.
- At the end of each milestone, review the full diff against `main`, run the relevant checks and present the results and remaining limitations to the user. Wait for the user's approval before merging or starting the next milestone.
- After approval, switch to `main` and use `git merge --squash codex/milestone-<number>`. Review the staged diff, run `git diff --cached --check` and commit once with the milestone number and outcome. Verify the merged result and retain the milestone branch with its detailed history.

## Character and animation workflow

1. Start with the approved [donghua references](references/README.md). For a new character, generate original ImageGen sheets for the turnaround, face, hair, expressions, gestures and clothing. Compare at matched angles as in `~/dev/novel/Valentina/Fine/Source`. The consort and gallery sheets have passed their first review.
2. Use OpenAI’s **SVG & 3D Design** plugin and the local **blender-anime-character** skill. Read `~/.codex/skills/blender-anime-character/SKILL.md` and its `references/motion.md` for character work. Keep the editable Blender master, rig, source textures and review views. Check deformation early, then compare the master and a fresh GLB import.
3. Follow the [consort rig and export guide](character/README.md). The live viewer poses a neutral skinned GLB with [rig.ts](src/motion/rig.ts) and [animate.ts](src/motion/animate.ts). Keep expressions, hands and cloth controls independent per actor. [The bake script](scripts/animate.mjs) derives the portable clips from the same motion.
4. Keep carried props separate from the rig. Store attachment points and contact timing per interaction. The existing pouch uses the hook and `Grip_R` at 54% (1.215 s) of Take or Return. Commit ownership once and show the recorded result after a seek. Check cancellation, feet, gaze, cuffs and hem in motion.
5. Reuse measured palace modules. Check the face in close-up and the action across the courtyard, in sun and shade. Benchmark one, five and ten animated figures on the Mac, then repeat with the distinct cast. The initial target is 30 fps at 1080p with five.

## Simulation and verification

- Keep world time, geometry and ownership independent of rendering. Run the planned perception checks with recorded commands before connecting hosted decisions. Track the cost of images, calls and retries.
- Run `npm test` for the current headless checks. For viewer or animation changes, use the relevant [build, browser and performance checks](README.md#local-development-and-verification). Review tracked exports before committing. Rebuilding the Blender master can overwrite manual edits.
- Keep inference in the local Pi-based wrapper. Only the protagonist keeps personal memories across deaths. Preserve first-life wins and replay without model calls. Model training is outside the pilot.
