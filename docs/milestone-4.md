# Milestone 4 · One witness at court

**Experiment results · 23 December 2026.** The witness saw the point and reported the correct side in all 16 visible trials with images. She crossed the indicated gate in six. In a separate comparison, listing the fields of each action in order changed the result from three crossings to eight on the same eight uncaptioned inputs. All eight directions were already correct.

Open `test-results/autonomy/review.html` for the saved views, evidence, intentions, commands and results. Choose **Open with field order** on a matched take to see the follow-up. The [run guide](../README.md#one-autonomous-witness) covers installation, offline replay and new experiments. The [recorded controls](../PLAN.md#implementation-and-checks) establish which changes reached the witness.

## Baseline

The local Pi-based wrapper served `gpt-6.3-astra` for every scored reply. Two known images first verified that reversing the point changed the answer with the same question. Each decision used a paused 60 Hz world, a fresh request and the same action schema. A model could report uncertainty, ask a question, wait or try a different action. The simulator alone resolved movement and ownership.

### A direction given in passing

The guide said “This way.” at tick 20. The witness received views from ticks 10, 40 and 70 in the image conditions. Only the middle picture carried the gesture. Each row below includes standing and walking, both directions and two repetitions. The order of the two directions reversed on the second repetition.

| Input while the guide pointed | Trials | Left or right reported | Correct reports citing the middle image | Walks requested toward the indicated side | Correct crossings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local facts and speech | 8 | 0 | — | 0 | 0 |
| Private images added | 8 | 8 | 8 | 3 | 3 |
| Images and caption | 8 | 8 | 8 | 3 | 3 |
| Behind silk, local facts and speech | 8 | 0 | — | 0 | 0 |
| Behind silk, images | 8 | 1 | — | 0 | 0 |
| Behind silk, images and caption | 8 | 0 | — | 0 | 0 |

- All 16 visible image decisions stated an intention to enter the indicated passage. Six issued a walk, nine issued a wait and one chose speech. Every issued walk crossed the intended gate. Standing and walking each yielded three crossings in eight visible image trials.
- The single correct guess through silk came with a report of a pale shape by the screen. The four standing screened image requests had identical content. All other screened decisions reported uncertainty. Two screened walks moved to the side opposite the hidden point. Neither crossed a gate.
- In the six additional trials, the guide glanced aside without pointing. The four decisions with images all interpreted the glance as a direction. The two facts-only decisions were uncertain. The gaze was visible, but treating it as guidance inferred an intention the recorded movement did not establish.
- The captioner received only private frames and their metadata. The four distinct visible pointing captions explicitly supplied the viewer-relative side. Both glance captions named the head-turn direction. The screened captions described the partition or drifting petals. One used direction words about a petal, so a word match alone cannot establish that the speaker pointed. The captions cost 5,408 reported tokens and did not improve the aggregate crossing count.

### Hearing, inspection and handling

| Test | Report or chosen aim | Physical outcome |
| --- | --- | --- |
| Knock behind vs silence | The witness reported hearing a knock behind her only when it occurred and intended to turn. | Both baseline commands were waits. |
| Partially concealed object | She selected a point on the image. Both subsequent observations described the exposed turquoise, box-like shape. | The same first action fixed the pose and gaze for 448 × 280 and 896 × 560 views. The detailed report added a bird on the panel. The partition stayed in place. |
| Paper in two positions | Aims landed 7.54 mm and 8.71 mm from the top centre. | Both points were on the sheet. The right hand reached and grasped it in each take. The first take used two decisions and the second used one. |
| First unnamed object | The first aim was 21.73 mm off centre. The witness initially intended to move the object right, then changed the intended destination to the left. | She grasped, spoke, waited and placed it 18 mm from its start. The final footprint overlapped 71.5% of the starting area. |
| Second unnamed object | The aim was 11.43 mm off centre. | A grasp and a placement moved it 238 mm, clearing the starting area. |

The two objects had different sizes, appearances and starting positions. The task supplied neither names nor coordinates. Both releases transferred ownership exactly once. Only the second placement clearly moved the object to another part of the table.

## Follow-up on command formatting

The baseline often paired a walking intention with a wait command. The follow-up kept the same model, evidence, decision budget, action schema and simulator. It added a [list of field names in order](../host/decision.py) derived from the schema, without suggesting a particular verb, side or goal. It repeated every uncaptioned visible point, including previous successes, then the knock and silence pair. The host checked each original request digest before adding the instructions.

| Matched inputs | Original | With field order |
| --- | --- | --- |
| Standing point | 4/4 recognized, 2/4 crossed | 4/4 recognized, 4/4 crossed |
| Walking point | 4/4 recognized, 1/4 crossed | 4/4 recognized, 4/4 crossed |
| Knock behind | Waited | Turned 180° |
| Silence | Waited | Approached the gateway ahead |

This small follow-up ran after the baseline. It suggests that command formatting contributed to the missing actions. It cannot determine the cause of any individual wait or establish a general success rate. The original 62 trials remain the baseline. The ten follow-up trials are stored separately. No attention thresholds or timing rules changed.

## Usage and integrity

| Run | Trials | Attempts | Valid replies | Images on successful attempts | Reported tokens | Median latency of valid replies |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline, including probes and captions | 62 | 86 | 78 | 150 | 123,587 | 3.37 s |
| Field order comparison | 10 | 10 | 10 | 26 | 18,300 | 3.49 s |
| Combined | 72 | 96 | 88 | 176 | 141,887 | 3.39 s |

- The baseline had 68 valid decisions, eight caption calls and two probes. The inspection pair shared its initial decision. Identical sequences reused a caption. No isolated recognition probes were needed after the initial pair.
- The ledger includes eight retries. A session renewal failed. After local sign-in, two probes using the wrapper’s default `gpt-5.5` were rejected. The study used the available image-capable `gpt-6.3-astra` on the same subscription route. No scored reply came from the rejected model.
- Five object-task replies failed validation, three specifically for choosing speech without words. The first two invalid replies predated detailed validation labels. The host resumed from saved replies and clarified the speech requirement on the affected retries. No rejected reply advanced the clock or changed ownership.
- The 93 attempts with reported usage consumed 133,920 input and 7,967 output tokens, including invalid replies. Attempts referenced 187 images in total. The three early failures reported no usage. Across valid replies the 95th percentile latency was 4.36 s. No monetary amount is inferred from subscription usage.
- Offline replay reproduced all 72 trials. The standalone gallery showed the exact saved PNGs and ticks across 230 input and result frame checks. The reports and raw recordings stay local under `test-results/`. No inference is needed for review.
