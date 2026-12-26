# Run a different place

In **Setup**, select the Qing or gallery roles, adjust the number of residents and choose **Preview movement**. The browser can do this offline. To change rooms, open **Palace layout**, import [workroom.json](../tests/fixtures/workroom.json), then import [workers.json](../tests/fixtures/workers.json) as the cast. The resident with two known destinations can only visit those two by name. With no known places they stay nearby and look around. You can adjust each list under **Familiar voices and places**.

In **Starting place, size and robe** choose a named place, or keep **Assigned station**. Starting somewhere new gives a resident a view of the surroundings. Learning its name is separate. The fabric picker multiplies the original blue silk by an RGB tint. These choices travel with the exported cast. **Use original tint** restores the destination station’s fabric.

**Body size** changes the scale of one adult from 90% to 110%. The readout gives eye height in a neutral standing pose. A crouch or seat moves the real eye camera lower. Size changes stride, hand span and reach while objects and strength keep their settings. **Original size** removes the override, including when the imported station supplies a size of its own.

Switching to either court preset restores the palace. If an imported cast remembers a different layout, select **Use all places** or choose the new destinations separately.

The preview [chooses among known places](cognition.md#choosing-where-to-go) with a repeatable seed, personal preferences and recent experience. Restart repeats it. The opening **Routines** view also has optional scripted words and a delivery from the gallery file. A recorded rehearsal in the launcher uses the full private camera, clock and recording system with a simple walk-and-look controller. Neither local mode interprets the free-text goals. A previous recording remains available via **Recording** while previewing a new setup.

For local activity add a list such as `"stays": [{"place":"Back","seconds":20,"againAfter":90},{"place":"Bench","seconds":12}]` to a resident. Both places must be known. Durations are whole seconds from 1 to 3600. Omit `againAfter` for one planned stay. The order is free. The local routine may prefer rest, choose a shorter trip or return to an interrupted stay. Recordings store the cast with this data. Starting a new local copy of a recording starts a fresh routine.

In **Local visits**, choose **Seek company** or **Prefer quiet** with `"socialPreference": "company"` or `"socialPreference": "quiet"`. Omit this field for no preference. A local resident can remember [where they heard speech](cognition.md#voices-at-familiar-places). This choice affects their next destination. A hosted agent gets its own dated evidence and can choose freely.

Enable `"joinWalks": true` for a local preview resident willing to walk with someone they see heading the same way. In a custom room, enable `responsive` and give them familiar destinations. The optional preference is ignored without a camera.

Under **Local conversation**, each text box accepts up to six lines of 48 characters each. The corresponding optional cast field is `"localSpeech": {"greet": [], "acknowledge": []}`. The [local policy](../src/agent/courtesy.ts) requires a fresh view when the person signals a greeting, or a visible speaker, heard words, a nod and a gap. It leaves 18 seconds after speaking and two minutes before using the same line again. No other person gets the lists. Cast exports and local recordings keep them, so treat those files as private.

Check `node tests/day-courtesy.mjs` in the workroom. The two residents exchange a greeting in either direction without a reply loop. A thin screen lets the listener hear a guided speaker while preventing a visual acknowledgement. The check compares the observer’s pictures, sensory targets, motor states and timing on both sides, then seeks through both bodies at every tick.

The palace is one set of starting data. [A small workroom](../tests/fixtures/workroom.json) uses the same people, clocks, sensory contracts, physical actions and replay in a room beyond the gallery's bounds. It is a geometry fixture built from the existing meshes. Run this from the project root with a fresh output folder.

```sh
npm run day -- --setting tests/fixtures/workroom.json --cast tests/fixtures/workers.json \
  --out test-results/day/workshop --seconds 16 --turns 3
npm run day -- --out test-results/day/workshop --replay
node tests/day-replay.mjs test-results/day/workshop
```

Open `day.json` from the viewer. These commands use recorded decisions and make no provider calls. The rehearsal walks to available personal landmarks. It does not interpret the text of a goal. Replaying reads the original configuration from the session. The host runs the same layout and world checks before it can start any hosted requests.

## Author a setting

Use [Setting](../src/content/setting.ts) with a title, room, starting stations and places. A supplied room has a rectangular floor, tables, cases, panels and items. Use empty arrays for absent fixtures. The default scene uses the [measured palace](../src/day/room.ts) when the flag is omitted.

- Positions are metres. Y is up, the near edge has larger Z than the far edge and a yaw of zero faces +Z. Yaw and pitch in the file are radians. Positive yaw turns left, positive pitch looks down. The personal decision interface uses degrees for relative angles.
- The floor is a walkable rectangle with a margin for a body. Its edge limits walking. Add physical panels to block sight, hands or sound. Set the bottom height, width, depth, height and sound loss on each panel. Omit `open` for a fixed wall. A closed sliding panel can interrupt a route. A floor alone creates no acoustic barrier.
- [Physical types](../src/world/types.ts) describe each envelope. Furniture and a resting item's location use the horizontal centre of the base. Place loads on a support or assign exactly one owner and hand. Give loads size, mass in kg, grip span and an integer RGB colour. An optional finish changes the appearance. The physics has no item-name dispatch.
- Each station supplies a unique body ID, pose and optional voice, clothing tint and reach, span and lifting limits. A place marks a standing point with a final facing and optional head pitch. The viewer centres the wide shot and bounds panning using the supplied floor. The current renderer reuses the existing paving, fixtures and character mesh.
- Pair stations with [profiles](../tests/fixtures/workers.json) in array order. Each has a role, personal background and private goal. `familiar` lists zero-based seats whose voices this person recognizes. `knownPlaces` lists the place names they can request. Omission retains the older all-known setup. An empty list means none. Recognition is directional and can fail at a distance. Nobody receives the coordinates, roster, setting title or another person's background through this interface.
- Under **Familiar voices and places**, **Forms of address** accepts up to six comma-separated names or titles. In JSON set `"callWords": ["Senior clerk", "掌事姑姑"]` or omit it for none. Each term can be up to 48 characters, including spaces and hyphens inside a name. This is independent of the role label. Recognizing the phrase [can draw a glance](cognition.md#being-called) even from an unfamiliar speaker.
- Under **Familiar voices and places** select an optional **Favorite place**. The matching JSON field `favourite` must name one of this person's known destinations. It does not add a place, reveal its occupants or require a visit.
- Set `routine` to `true` to keep the resident’s decisions [local](day.md#choose-who-uses-the-model). The other people still perceive their public actions.
- An optional profile field `startAt` copies a place’s position, facing and pitch to the assigned body. Its voice, physical limits, holdings and private knowledge stay with it. A station or resident may provide `bodyScale` as a number between 0.9 and 1.1. A resident value takes precedence. Explicit station `reach`, `span` and `lift` values still hold. An optional `fabric` overrides the station’s tint with an integer between 0 and 16777215. White (16777215) leaves the original material unchanged.
- The day launcher uses one to five people. A setting may have more unused stations. An unknown place, duplicate voice, blocked station or invalid room fails before model checks. Small, single-level, axis-aligned rooms are the tested range. The current navigation graph and the camera ranges are sized for these rooms.

## Extend a capability

1. Define the body-level request and measurable preconditions. Express the target as a direction, personal landmark or point on a supplied image. Keep identifiers and authoritative coordinates inside the simulator.
2. Resolve the action against the world at contact, including intervening changes. Emit physical changes once and expose only their perceivable consequences. Keep completed effects on interruption. A missing rule is a developer gap, independent of the resident's own interpretation.
3. Pose the same body at the same ticks for the spectator and private cameras. Only the spectator may remove occluding architecture. Keep stored frames and goals private.
4. Test a second object or different room, a miss, an obstruction and a save on each side of contact. Vary a visible cue with the words fixed. Repeat behind a screen and with a moving spectator. Compare complete requests including timing and targets.

Run `node --test tests/setting.test.ts`, `node tests/day-perception.mjs` and `.venv/bin/python -B -m unittest tests.test_day`. The workroom test shifts a block on the bench. The short utterance stays intelligible on both sides of the screen. The covered change produces identical packets at ticks 0 and 60. The uncovered change alters the pictures alone.

The shared [motor functions](../src/core/motor.ts) take a start tick, point and a movement’s duration, response delay, speed limit and correction range. Ankle swings and wrist paths both use `travel`. `steer` takes movement evidence from the chosen detail and `advanceTarget` integrates accepted corrections. The caller owns balance, obstructions, the endpoint used on the skeleton, and any effect at contact. Run `node --test tests/motor.test.ts` to compare a downward wrist path with a faster low foot swing using the same controller. This tests foot targeting independently of any rules for striking an object.

## A physical extension across layouts

A [slide](../src/world/slide.ts) is a short hand stroke on a horizontal support. In a new session the decision model supplies an eligible frame, a point in that picture, a hand and a body-relative displacement. For example, `shift: [0.16, 0]` asks for 16 cm toward the person's left. The controller reconstructs a fixed point at the observed depth. It never supplies a list of movable objects. Another person can take the item away before contact.

The simulator checks the current hand, point, reach, sight barriers along the arm and opposing contacts. The starting force estimate compares mass times the optional `friction` coefficient (default 0.45) to one-hand lift capacity in kg-equivalent units. Once moving, the item stays on its support and the fingers follow. A swept box and intermediate table-edge tests can stop it partway. There is no transfer of ownership. Loss of support stops the hand at the last safe position. This model does not yet simulate falling objects, rotation or imparted momentum.

- `node --test tests/slide.test.ts` checks light, heavy, wide, obstructed and contested loads, plus pause, cancellation and replay.
- `node tests/day-slide.mjs` tries the action using actual depth from the workroom camera. A stone and a slip of paper both travel 16 cm under the same instruction. Repeat with each one resting on a board and aim at the exposed corner of the board. Both layers move the same distance. A screen hides the difference at all four dispatches and prevents the slide. The test also checks the animated grip socket against the intended contact.

### Movable supports

Set an item's optional `bearingKg` to a positive number to give it a rigid horizontal top with that load limit. Without this property the item cannot serve as a platform. For instance, add the following shapes to the workroom's `room.items` in place of the existing sample.

```json
[
  {"id":"board","label":"board","width":0.29,"depth":0.178,"height":0.032,"color":7357219,"kg":0.6,"grip":0.05,"bearingKg":1,"location":{"at":{"x":13,"y":1.015,"z":-10.235}}},
  {"id":"sample","label":"sample","width":0.091,"depth":0.066,"height":0.056,"color":3312257,"kg":0.21,"grip":0.063,"location":{"at":{"x":13,"y":1.047,"z":-10.235}}}
]
```

[Support](../src/world/loads.ts) is derived from resting geometry each time. The complete footprint has to fit on a single portable surface. All layers count against each supporting item's capacity. A hand may slide an upper load within its support, or move a lower layer with everything on top of it. During a stroke, pressure holds the connected pile together. The base of a loaded group needs continuous full contact on one table or portable top. The motion is slow enough that the layers are assumed to stay together. The layers can move together without being fastened.

Run `node --test tests/loads.test.ts` to change mass, order, interference from a second person and obstruction height. Only the upper load encounters the high stop. Both layers stop together. Replaying the interrupted motion preserves the last safe positions.

In a new day (`carryLoads`), try the [loaded board](../tests/fixtures/carry.json) and [two residents](../tests/fixtures/workers.json). Choose **Visitor**, **Pick up**, and the exposed near edge of the board. Leave the small item on top. Select **Move… → Back**, then **Set down** and tap the second table. Or select **Move… → Hold out**. Another person can take the board, take a reachable object on top or leave it with the giver.

[Carrying](../src/world/cargo.ts) uses one grip. The arm feels the combined mass. Each layer retains a distinct location, which moves with the base. The solver sweeps their boxes as the hand moves and stops at resistance, including when turning a corner. The base stays level and aligned to the world axes. A piece on top can [slide or tip](physics.md#slipping-and-tipping) when the carrier accelerates. Older sessions without `loadDynamics` keep the layers together. Sessions without `carryLoads` still require unloading the base before lifting it.

Run `node --test tests/cargo.test.ts` for changes to capacity, movement and obstacles. `node tests/day-cargo.mjs` uses private pictures for pickup and handoff with two different loads. `.venv/bin/python -B -m tests.cargo_replay` changes the colour in the complete recorded loop. A local control accepts one colour. When a screen covers the view, both versions have identical receiver inputs including timing and speech.
- The capability flag belongs to the [session](../host/day.py), independent of the scene. Earlier recordings retain their original schema and geometry. To add a related movement, route the private request through [controls](../src/perception/actions.ts), implement contact and interruption in [world](../src/world/world.ts) and derive the pose from its saved state. Preserve the outcomes of completed parts when a later action fails.

### Using the other hand

In a [new day](../host/change.py) the `handChange` flag allows a resident to request this movement on its own or in a sequence.

```json
{"fromHand":"right","action":"switch"}
```

Specify the hand that carries the load when the movement starts. A picture, item name and recipient are unnecessary. With the workbench above, take the board in the right hand, then use **Move… → Change hands**. The board and its contents move together. Try stopping before and after the [new grip](cognition.md#changing-hands). Each piece keeps its actual owner and hand on replay. This also works seated if the movement clears the lap.

### Offering an object to another person

When a person holds an object they can extend the occupied hand into open air. The following request is relative to the person's current body. The three numbers are leftward displacement, height above the floor and forward displacement in metres.

```json
{"extend": [-0.123, 1.2, 0.54], "holdSeconds": 8, "hand": "right", "action": "offer"}
```

A new session accepts a hold of 1 to 18 seconds. A picture-directed offer uses eight seconds. This is time spent holding still, after the initial reach. The person can look, speak or withdraw before the other acts. A paused extension resumes with the remaining time. No recipient is specified. A second person must choose to take it with a free hand using a surface in their own current view. Hearing agreement cannot transfer ownership.

The [contact solver](../src/world/contact.ts) tests reach, obstructions, the current three-dimensional load, grip span and lifting capacity. After a successful exchange the new grip is relative to the same base. The giver lowers the empty hand. The portable rigid items keep their world orientation. Soft deformation, simultaneous shared loads and continuous finger collisions are still approximations.

Run `node tests/day-offer.mjs` for a workroom handover with a paper slip and a small weight. Each receiver sees the object at tick 300 and returns a recorded answer 165 ticks later. Both successful contacts occur at tick 538. For the slip the two grips are 78 mm apart. The object base moves less than 2 mm across the transfer. With the screen in place, the two complete receiver requests match and no transfer occurs. Refusal and a delayed reply after retraction also leave the original hand loaded. `node --test tests/offers.test.ts` checks cancellation, save and restore, grip, mass, obstruction, touch and the earlier offer timing.

### Moving a screen on a rail

A panel can travel parallel to its broad face. Supply the scalar centre positions at the two stops in metres along X for a wide panel or Z for a deep one. Start it anywhere between those stops. For example, the following panel is closed.

```json
{"x": 13, "y": 0, "z": -10, "width": 0.9, "height": 2.6, "depth": 0.06,
 "finish": "lattice", "loss": 46, "rail": {"closed": 13, "opened": 13.8}}
```

The older `open` flag models a pocket door that retracts entirely. Omit it for a rail. Leave space along the track for the full thickness of the leaf. The rail does not bypass a wall. Open and close use the same first-person aiming rules as a lid. The actor must be able to reach the selected patch throughout the movement. The hand, barrier, step clearance and sound path follow the stroke. A partially moved screen stays where the last successful step put it. An attempted walk can still be blocked. A person must decide to operate the panel.

`node tests/day-door.mjs` opens a screen in the workroom, looks at its new position and closes it from a second private view. The revealed load differs in colour at tick 180. Without opening the panel, all six requests match. Ten sampled hand positions stay within 2 mm of the moving patch. `node --test tests/doors.test.ts` also covers both axes, competing hands, obstructions, sound, interruption and restoration.

The built-in palace uses `"joinery": true`. Add this to `room` in another setting to apply [the detailed woodwork](../src/art/joinery.ts) to panels with `"finish": "lattice"` measuring at least 0.53 m across, 1.6 m high and 28 mm thick. The beveled rails, paper and recessed pulls fit on both sides of the same opaque slab. Fixed panels subdivide by width. A moving leaf keeps its own travel and handle location. The geometry follows [the approved fittings](../references/palace/07-screen-doors-and-railing.png). The [flower and scrolls](../src/art/gilding.ts) use shared paths for colour, height and the metal finish at hand distance and on the gallery beams. The same finish aligns the grain with each member of the railing. A [turned stone base](../src/art/column.ts) follows the measured footprint of each column. Existing palace recordings keep their original private renderer when replayed headlessly. Their spectator view can show finer detail.

Run `node tests/day-joinery.mjs` for fixed views of the chamber, gallery, pull, railing and a stone base, physical bounds on both renderers and an earlier camera before and after scene changes. The test also steps the camera a quarter pixel at a time horizontally and vertically in nine views. It measures brightness changes beyond both endpoints of a one-pixel shift and checks that returning restores the exact image. The [spectator planting](../src/art/growth.ts) bends the existing trees between joints and attaches the blossoms and leaves to their stems. The check transforms the leaf and flower vertices into world coordinates to catch growth through the gate wall. Earlier private cameras keep their original foliage. `node tests/day-door.mjs` compares the full observer input with both finishes.

### Placing a pair of sliding screens

Put `doorways` alongside `room` and `places` in a layout. Give each doorway a unique name. The point is the middle of the gap, facing the side with the two standing positions. This example fits a floor covering +4 to +12 on X and −11 to −3 on Z.

```json
"doorways": [
  {"name": "Study", "x": 8, "z": -7, "span": 5.5, "opening": 1.6, "height": 2.85,
   "facing": "south", "loss": 30, "closed": true}
]
```

The [module](../src/content/doorway.ts) lays out two fixed returns, low sills and two parallel sliding leaves. `opening` is the full clear width in metres with both leaves parked. The minimum span is twice the opening plus 0.32 m. Allow walking space on both faces. A long slide can take more than one reach. Each panel attenuates sound by `loss` dB along a direct path crossing it. These acoustic figures are tuning values.

The generated stops are **Study · left screen** and **Study · right screen** as seen from the front. Include either in a resident’s `knownPlaces` if restricting her map. A `passage` stop stays out of casual visits unless chosen as a favourite. Supplying `rail.pull` directly on a single panel places the recessed fitting that many metres from the closing edge. The pull helps aim a hand. Contact still requires the pictured surface to be within reach.

Run `node --test tests/doorway.test.ts` to check four facings, hearing, blocked travel, deliberate gaze override and an interrupted closure. `node tests/day-screens.mjs` clicks the hardware in twelve actual private views, measures the grip for 720 ticks of travel and seeks to both sides of each end stop. Older recordings retain their original jambs and static walls.

### Placing enterable halls

Use a top-level `pavilions` array in a setting with an explicit floor. Each point is the middle of a threshold. Here two buildings face across an open space on a floor extending from 10 to 30 in X and −30 to −10 in Z.

```json
[
  {"x":20, "z":-22, "bays":7, "facing":"south"},
  {"x":20, "z":-16, "bays":3, "facing":"north", "closed":true}
]
```

The [module](../src/content/pavilion.ts) uses 3, 5 or 7 bays of 2.75 m. Facing is south (+Z), east (+X), north (−Z) or west (−X). The back wall is 5.12 m behind the threshold. Allow 1.2 m on each side for eaves. Leave the approach clear of furniture. The building creates physical partitions, two moving leaves and posts with conservative square collision bounds. The roof, lintel and brackets are visual. Default doors stand open. If both are closed, a resident must operate at least one before crossing. Walking toward a named place never opens a door.

Add furnishings, personal places and stations separately. The editor supports up to 12 modules in one layout. Check clearance and routes yourself when combining modules, since overlapping buildings can seal off an otherwise valid place. The built-in five-bay north hall appears in new sessions, while earlier recordings keep their original view. The other distant roofs around the perimeter are scenery.

- Run `node --test tests/pavilion.test.ts` to check the 42 directed routes touching the two new stops, as well as opening, hearing, closing and crossing on a rotated floor.
- Run `node tests/day-hall.mjs` for the observer and private views at the threshold. Select the fifth resident in the opening routines and press **2** to follow the same route.
- Run `node tests/day-walks.mjs 10 109 --hall` for 20 paired five-minute local previews. On this layout, anticipating nearby walkers reduced abandoned walks from 480 to 104. The closest recorded separation was 0.65 m. These runs use the preview routines.

### Offering a place to sit

A seat is a clear, solid horizontal support. Add it to `room.tables` using the same measured boxes as other furniture. The [seat solver](../src/world/seat.ts) accepts a top 0.40–0.51 m above the floor, at least 0.46 m across the edge and 0.328 m deep. Leave space for the feet, the turning body, knees and other people. A person can aim at the surface of a bench or another support in their own picture when it is within 2.1 m. Possessing prior knowledge of a place is unnecessary. Someone else can get there first.

A local routine can also request a rest at one of its named stops. For example, a bench centred at X 13 and Z −12 with a 0.48 m depth and 0.45 m top can use this stop on its +Z side.

```json
{"Bench":{"x":13,"z":-11.384,"yaw":0,"rest":{"x":13,"y":0.45,"z":-12}}}
```

The `rest` point selects the support for a preview. It never gives the hosted agent a hidden target. No sitting occurs if the physical check fails. The next walk rises first. Run `node tests/day-seated.mjs` and `node tests/day-drape.mjs` for first-person and cloth checks at both limits.

### Reaching across a surface

New days enable `leanReach`. For standing reaches, placements and short sliding motions with the aim 0.85–1.39 m high, [posture](cognition.md#reaching-with-the-whole-body) depends on the person’s own reach, grip offset and initial aim. The person can stop before or after touching a surface. A walk waits for balance to return. A heavy or blocked object can stay where it was. Run `node --test tests/bend.test.ts` and `node tests/day-lean.mjs` to check both hands, contact timing and the skinned garment.

With `gatherSleeves` enabled, the arm bends around the edge of the work surface, the palm tips down and the cuff lifts as the wrist extends. [The hand solver](../src/motion/precision.ts) uses the current rig’s arm span. It cannot grant a transfer. Older recordings retain their original motion.

Run `node tests/day-sleeves.mjs --full --compare` for a 90-point grid with paper and 180 further positions with paper or a heavier block in the other hand. The test checks the skinned arm, fingers and cuff every tick. Both versions transferred 233 items and missed 37. Arm penetration over 1 mm fell from 13 attempts to zero. The largest change in grip position between 60 Hz frames fell from 121 to 26 mm. These checks cover the tested desk heights and aims. Loose cloth, sleeves crossing one another and other supports can still intersect.

### Reaching down

In a new day the floor can support an item. Set the base of its `location.at` at `y: 0` within the floor bounds. Leave room for feet, walls, furniture and other loads. The same item can be slid, retrieved, set on a bench or put back down. It can now obstruct a step. Its position never enters another person's map of familiar places. A path around a new obstruction may take another decision.

Try the [two samples](../tests/fixtures/low.json) with the [two residents](../tests/fixtures/workers.json). Take the visitor's role. Pick up a sample, aim **Set down** at the bare paving between the samples, then pick it up again. Use **Move… → Bench** to try the same placement on a low support. The visitor can look down far enough to see between the sleeves. The same reach, placement and slide commands work in a model session.

The world option `lowReach` enables this for other layouts. [Body lowering](../src/world/bend.ts) uses the actor's aim and the offset of the held object. It checks clearance while moving. Hand contact still depends on what occupies that point when the hand arrives. A seated person must rise to use the deep reach. Rigid boxes, sampled clearance at the head and hip, and corrective garment shapes approximate contact. Tight spaces, twisted poses and unusual loads may still cause clipping.

Run `node --test tests/bend.test.ts`, `node tests/day-bend.mjs` and `.venv/bin/python -B -m tests.low_replay`. The first tests contact, blocking and interruption. The second checks actual joint and clothing positions. The third tests a choice from a person's private image with a visible or hidden change of colour.

### Composing existing movements

In a new situated session, a resident can ask to perform short movements together. This example turns 45 degrees, steps forward in the new direction and looks down. All units and limits match the individual actions.

```json
{
  "sequence": [
    { "degrees": 45, "action": "turn" },
    { "left": 0, "forward": 0.6, "action": "walk" },
    { "yaw": 0, "pitch": 28, "action": "look" }
  ],
  "action": "sequence"
}
```

The [workroom check](../tests/sequence_replay.py) shows how to use a single private picture to request two contacts. Use a fresh observation instead if the new view matters to the next movement. To add a primitive, implement its ordinary action and physical validation first. Then decide what to bind at observation and what to resolve from the body later in [sequence.ts](../src/world/sequence.ts).

### Extending the decision interface

The host builds a versioned response from the [session's capabilities](../host/repertoire.py). A stored schedule determines the allowed vocabulary and exact instructions for replay. Leave earlier response types and guidance intact. For a new command, add a strict response type, pair it with guidance in the table and enable it in the schedule for fresh sessions. For a compact day, add its schema to `COMPACT` as well. New guidance after the base set is appended in order. Keep the physical implementation and private observations independent of the model. A host request cannot directly pass an object key, the location of another person or world coordinates. Exercise both the selected action and rejected, hidden and interrupted cases. [Retracing](cognition.md#finding-the-way-back) is an example of associating a personal observation with locomotion without changing any setting file.

### Writing and carrying information

Import [lettering.json](../tests/fixtures/lettering.json) as a layout and [workers.json](../tests/fixtures/workers.json) as the two residents. The first hand holds a shaft with six units of pigment. The green sample and the shaft have no role or story logic. The default palace has no added stationery. No action vocabulary depends on whether a particular tool exists.

A flat item with `marks: []` can receive pigment. A tool with `pigment: {"color":398568,"units":6}` can apply it from its base centre. The optional `shape: "cylinder"` has equal width and depth. Narrow upright cylinders from 10 to 20 mm across and at least four diameters high use a [three-finger grip](../src/motion/precision.ts) even when they have no pigment. Obstruction and rest tests use the enclosing box. Set the initial grip height with `anchor.y` when starting in a hand.

A resident can aim at a spot in the current view. A sample physical request is

```json
{"text":"东门","size":0.035,"hand":"right","frame":1,"uv":[0.5,0.54],"action":"write"}
```

The aim marks the middle of a line. It extends left to right from the writer's stance. `size` is the width of one cell in metres, from 0.012 to 0.052. [Writing](../src/world/writing.ts) takes 73 ticks to reach, 46 per character and 44 to withdraw. The host accepts up to 16 letters, numerals, punctuation marks, symbols or internal spaces. A surface holds 160 visible characters. Each finished non-space consumes one unit. A person can interrupt a line, move the paper or exhaust the supply. Earlier marks remain. A typed intention, actual pigment and a reader's interpretation are three separate things.

The reader sees only ink in an image. Moving the surface carries the inscription. Covering it hides the marks. A spectator can jump to the first physical mark in **Dialogue**. The animation approximates pen motion. A system font supplies each completed glyph. There is no automatic transcription, authorship, joined script, character-by-character language recognition or partially drawn glyph simulation. Font coverage can vary on a different computer.

- `node --test tests/writing.test.ts` checks interruption, cancellation, edges, competing tools, different surfaces, exhaustion, live removal of a sheet and the saved state at every tick.
- `node tests/day-grip.mjs` measures the skinned vertices of both hands through 2,676 poses on six diameters. The maximum absolute radial error at the nearest thumb, index and middle fingertip vertices was 0.12 mm. The test also checks a clean release and a fresh rig.
- `node tests/day-writing.mjs` holds the spoken words fixed and changes 东门 to 西门 on two surfaces. The marks finish at ticks 129 and 175. The visible reader first gets different pixels at 130. Behind the partition the complete stream and all five requests match.
- `.venv/bin/python -B -m tests.writing_replay` runs a silent two-gate control from the [original example](two-gates.html). A recorded writer targets the sample by colour. A second controller measures horizontal or vertical blue strokes in a new inspection, then points left or right. The hidden inputs match and neither signal elicits a point. This verifies information transfer and replay with known image features. It does not measure a model's reading ability.
