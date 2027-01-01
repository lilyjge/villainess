# The young consort

## Practice figure for the physical lab

[Full body](views/Practice-turn.jpg) · [Hand studies](views/Practice-hands.jpg) · [Editable practice rig](practice.blend) · [Portable skin](../public/models/practice.glb) · [Design notes](source/anatomy/design.md)

The lab pairs the day head, hair and pins with a separate training outfit and continuous wrist, palm, finger and foot surfaces. The practice master contains the body below the head. It keeps the small crease map packed and the palms editable before subdivision. Each physical link has a matching bone. The extra `Half_` and `Elbow_` frames round the skin at a bend and distribute forearm twist. They have no mass or commands. The [pose adapter](../src/lab/practice.ts) reads solved transforms for both cameras. Clothing can still intersect at a deep fold.

Run `npm run body:model` with Blender 5.2.5 to build into `test-results/anatomy/model`. Set `BLENDER` to the executable if needed. The [build](source/anatomy/build.py) uses neutral dimensions from the [physical tree](../src/physical/human/body.ts) and compares the reopened master and a fresh GLB import in two poses. Only `npm run body:model -- --install` replaces the practice master and export. Preserve manual edits first. Neither command changes the day assets. Run `node --test tests/practice.test.ts` to check deformed skin at solved contacts, joint alignment, ground clearance and switching between the two rigs.

## Day at court

[New Blender master](consort-day.blend) · [Neutral export](../public/models/consort-day.glb) · [Imported portrait](views/Day.png) · [Four angles](views/Day-turn.jpg)

Keep the original pale blue crossed robe, raised bun, single white blossom on her right, pearl drops and long sleeves. Match the softer continuous jaw, warm cheek planes, dark swept hair and attentive amber eyes in [sheet 02](../references/consort/02-face-and-hair.png). At three quarters the first version had a sharp corner below the cheek and the temple roll covered most of the ear. The revision rounds that transition, lifts the roll, refines the grain and wisps and changes the brow, eyelids and iris. The bun still has larger, simpler sections than the painting. The fitted clothing and rig limits below still apply.

![The second day revision seen straight on, at three quarters, in profile and from behind](views/Day-turn.jpg)

The second pass softened the chin in profile, set the lower lids into the cheeks and shifted the irises a little farther apart. At the temple, one wider sweep replaces visible gaps between narrow rolls. The loose strands now follow that surface. The plum sits higher on the pin so more petals clear the crown. The straight-on view still hides part of one petal. The turn sheet shows one physical pin from every angle.

This alternate rigged master and neutral export come from `83a6c2f`. Its matching generators and source textures remain in `character/source` at that commit. The scripts on this branch still target the original gallery model. Keep the two masters separate.

## Original gallery model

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

From the repository root, these commands use Blender’s bundled Python and NumPy. The first command regenerates the master and neutral GLB from the editable sources. Save a copy of direct Blender edits before rebuilding.

```sh
BLENDER="/Applications/Blender.app/Contents/MacOS/Blender"
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/build.py
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/check.py
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/plates.py
```

For a separate build, append `-- --blend /tmp/consort.blend --glb /tmp/consort.glb` to the build command. Use `-- --blend-only` to regenerate just the native scene. The maps in [source/textures](source/textures) are generated by [pigments.py](source/pigments.py) when missing or older than the source file.

The review tool accepts a framing name, yaw in degrees, optional elevation, expressions, a file label and an optional pose. These examples render a matched study of the master and a fresh GLB import.

```sh
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/review.py -- /tmp/consort-review body/0 body/90 body/180 body/0/0/Blink=1/Bow/bow
"$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P character/source/review.py -- /tmp/consort-glb head/0 head/-35 head/90 head/0/0/LookLeft=.8,Blink=1/Closed --model public/models/consort.glb
```

The fitting poses in [fitting.py](source/fitting.py) are checks for the rig. The interactive actions live in the application. The verification script opens both model files, checks the skin and counts, exercises every expression and grip, closes and reopens the eyes with a retained gaze, samples seven poses and makes a reversible edit to the flower in memory.
