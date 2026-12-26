# The young consort

## Day at court

[New Blender master](consort-day.blend) · [Neutral export](../public/models/consort-day.glb) · [Imported portrait](views/Day.png) · [Four angles](views/Day-turn.jpg)

Keep the original pale blue crossed robe, raised bun, single white blossom on her right, pearl drops and long sleeves. Match the softer continuous jaw, warm cheek planes, dark swept hair and attentive amber eyes in [sheet 02](../references/consort/02-face-and-hair.png). At three quarters the first version had a sharp corner below the cheek and the temple roll covered most of the ear. The revision rounds that transition, lifts the roll, refines the grain and wisps and changes the brow, eyelids and iris. The bun still has larger, simpler sections than the painting. The fitted clothing and rig limits below still apply.

![The second day revision seen straight on, at three quarters, in profile and from behind](views/Day-turn.jpg)

The second pass softened the chin in profile, set the lower lids into the cheeks and shifted the irises a little farther apart. At the temple, one wider sweep replaces visible gaps between narrow rolls. The loose strands now follow that surface. The plum sits higher on the pin so more petals clear the crown. The straight-on view still hides part of one petal. The turn sheet shows one physical pin from every angle.

The build, check and review scripts default to **consort-day**. The GLB contains 98,940 triangles, 58,450 vertices after seam splits, 51 bones and 13 morph slots. Blender 5.2.5 and a fresh import passed the deformation checks below. Fourteen matched views at 82% scale with seven samples per pixel averaged 0.03 levels of absolute channel difference on the 0–255 scale, including a blink during a sideways look, speech and full-body profiles. This measures export fidelity. Use the art sheet to judge the likeness.

The gallery and portable clips still use `consort.glb`, generated at `ab1dc8b`. The first day revision is preserved at `bc14c20`. New day sessions save `schedule.daySkin = 2`. The offscreen worker selects the [earlier GLB](archive/consort-day-v1.glb) when that field is absent or 1. It rejects unrecognised versions. A historical performance can play with the current spectator rig while its recorded images and its verification use the earlier eyes. When revising this rig again, preserve the current GLB and update the version in [the host](../host/day.py) and [worker](../scripts/experiments.mjs).

The palace spectator uses [separate materials](../src/art/costume.ts) to bring out the thread, woven pattern, amber irises and swept hair in the shade. The reflection follows the lengthwise texture direction with smoothed tangents on a shared copy of the original hair geometry. The private camera keeps the original materials so its recorded exposures remain reproducible. Use `node tests/day-materials.mjs` to check front, profile, rear, three-quarter and full-length views in the gallery, garden and room. The test also checks the head, waist, skirt and hem for foreground obstructions. See `test-results/day/views/finish-gallery1.png` and `finish-garden4.png`.

## Original gallery study

[Editable Blender master](consort.blend) · [Neutral browser skin](../public/models/consort.glb) · [Portrait](views/Portrait.jpg) · [Construction notes](source/design.md)

![The model at the front, in three-quarter view, in profile and from behind](views/Turnaround.jpg)

## Edit the figure

Open the master in Blender 5.2.5. Select **Consort**, then open **Object Properties → Custom Properties**. The twelve sliders are native Blender properties. A single Blink slider moves the eyelids and the eye surfaces together. Try LookRight at 0.78, Worry at 0.42 and MouthOpen at 0.15. Set Blink to 1 and back to 0 to retain the gaze. Setting every slider to 0 restores the neutral expression and hands.

Enable viewport overlays to see the bones. The four bone collections separate whole-body motion, hand gestures, the loose garments and jewelry. In Edit Mode on a mesh, use its **Study** vertex groups to select individual parts. For example, **Nephrite → Study • Carved plum** isolates the flower petals. The shape keys remain editable on the Amber, Expression and Hands meshes.

All three image maps are packed. The **Pigment** color attribute provides the local color and gradients. The materials on the fabric, hair and irises multiply it by the packed pattern. The studio collection contains the camera and lights. The browser supplies its own lighting and actions.

## Animate

The character stands on the floor at the origin. Blender uses Z up with the face pointing toward negative Y. The GLB uses Y up and faces positive Z. Her left side is positive X in both. The working height of 1.809 m includes the updo.

| Control | Use |
| --- | --- |
| Root, Hips, Spine, Chest, Neck, Head | Locomotion, posture, bows and head turns |
| Clavicle, UpperArm, Forearm, Hand | Mirrored left and right arm chains |
| Cuff | Keep the hanging fabric below the wrist. When hands fold together, turn the hanging ends outward to clear the skirt. |
| Skirt, Hem_L, Hem_R | Delay the pleats behind a stride and keep the hem above the ground |
| Thigh, Shin, Foot, Toe | Placement of each slipper |
| Thumb, Index, Middle, Ring, Little | Two joints per digit. The second joint has the Tip suffix before the side. |
| Grip_L, Grip_R | Markers for a small cord or carried object. The Pinch sliders close the fingers around the corresponding marker. |
| Earring_L, Earring_R | Rotate the drops independently of the head |
| Amber | LookLeft, LookRight, LookUp, LookDown, Blink |
| Expression | Smile, Angry, Worry, Surprise, MouthOpen, Blink |
| Hands | Pinch_L, Pinch_R |

In a GLB viewer, drive both targets named **Blink** with the same value. Directions are from the consort’s point of view. The browser skin has 51 joints, nine mesh primitives, eight materials, three embedded maps and 85,632 triangles. Each vertex uses up to four bone weights. The 13 morph slots represent 12 distinct controls.

The gown is layered and skinned for walking, bowing, listening and reaching. Its inner surfaces have open edges under the overlapping fabric. The hidden legs blend toward the skirt above the ankles so the knees stay inside in the fitted poses. The sleeves and hem have no collision simulation. A deep squat can put the hem below the floor, and an overhead reach can fold the suspended sleeve back over itself. Adjust the garment controls for motions outside the gallery sequence.

## Rebuild and inspect

From the repository root, these commands use Blender’s bundled Python and NumPy. The first command regenerates the day master and neutral GLB from the editable sources. Save a copy of direct Blender edits before rebuilding.

```sh
BLENDER="/Applications/Blender.app/Contents/MacOS/Blender"
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/build.py
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/check.py
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/plates.py -- --day
```

For a separate build, append `-- --blend /tmp/consort.blend --glb /tmp/consort.glb` to the build command. Use `-- --blend-only` to regenerate just the native scene. The maps in [source/textures](source/textures) are generated by [pigments.py](source/pigments.py) when missing or older than the source file.

The review tool accepts a framing name, yaw in degrees, optional elevation, expressions, a file label and an optional pose. These examples render a matched study of the master and a fresh GLB import.

```sh
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/review.py -- /tmp/consort-review body/0 body/90 body/180 body/0/0/Blink=1/Bow/bow
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/review.py -- /tmp/consort-glb head/0 head/-35 head/90 head/0/0/LookLeft=.8,Blink=1/Closed --model public/models/consort-day.glb
```

The fitting poses in [fitting.py](source/fitting.py) are checks for the rig. The interactive actions live in the application. The verification script opens both model files, checks the skin and counts, exercises every expression and grip, closes and reopens the eyes with a retained gaze, samples seven poses and makes a reversible edit to the flower in memory.
