// A local, portable inspection sheet from the same exact PNGs as the assertions.
// Only successful runs reach this writer. It never renders an inferred view.
import { readFile, writeFile } from 'node:fs/promises'

const mm = (n) => (1000 * n).toFixed(2) + ' mm'
const count = (n) => n.toLocaleString('en-US')
async function picture(root, name, caption, uv) {
  const png = await readFile(root + name + '.png', 'base64')
  const aim = uv ? `<i style="left:${100 * uv[0]}%;top:${100 * uv[1]}%"></i>` : ''
  return `<figure><div><img width="448" height="280" alt="${caption}" src="data:image/png;base64,${png}">${aim}</div><figcaption>${caption}</figcaption></figure>`
}
function comparisons(root) {
  return async function comparison(title, description, frames, changed) {
    const label = changed === undefined ? '' : `<span>${count(changed)} changed pixels</span>`
    return `<section><div><h2>${title}</h2>${label}</div><p>${description}</p>
  <article>${(await Promise.all(frames.map((args) => picture(root, ...args)))).join('')}</article></section>`
  }
}

export async function report(m) {
  const root = 'test-results/senses/'
  const comparison = comparisons(root)
  const a = m.privacy
  const cards = [
    comparison(
      'Which way?',
      'The guide says “This way.” Both decisions at tick 50 include the earlier view at tick 20. The words, actions, targets and timestamps match.',
      [
        ['visible-left', 'Left · tick 20'],
        ['visible-right', 'Right · tick 20'],
      ],
      m.visible.changed[1],
    ),
    comparison(
      'After the gesture',
      'At the decision itself the hand has already returned. Only the earlier image preserves the signal.',
      [
        ['visible-later', 'Current image · tick 50'],
        ['away-left', 'A witness looking away · tick 50'],
      ],
    ),
    comparison(
      'Behind silk',
      'The same phrase reaches the listener. Reversing the gesture leaves the entire private stream and both decision packets identical.',
      [
        ['hidden-left', 'Left behind the panel'],
        ['hidden-right', 'Right behind the panel'],
      ],
      m.hidden.changed.at(-1),
    ),
    comparison(
      'Three listeners',
      'With the door closed, the nearest listener recognizes the speaker. The listener shown here hears a voice without words and the farthest hears nothing. Opening the door makes the words audible to all three. A whisper still reaches the distant listeners only as a voice.',
      [
        ['door-closed', 'Across the door · a faint voice ahead'],
        ['door-open', 'Door open · “The bell has rung.”'],
      ],
    ),
    comparison(
      'A brief bow',
      'The host says “Good morning.” At tick 30 the eyes differ. After the bow the images match again.',
      [
        ['bow-up', 'Gaze held'],
        ['bow-down', 'Gaze lowered'],
      ],
      a.bow.changed[1],
    ),
    comparison(
      'Face covered',
      'Hands and words stay fixed. Both the screened observer and a late arrival receive identical evidence across the two takes.',
      [
        ['masked-up', 'Gaze held behind silk'],
        ['masked-down', 'Gaze lowered behind silk'],
      ],
      a.masked.changed[1],
    ),
  ]
  for (const [key, name, object] of [
    ['gallery', 'Covered gallery', 'Folded fan'],
    ['outerCourt', 'Outer court', 'Jade seal'],
  ]) {
    const trial = a[key]
    cards.push(
      comparison(
        name,
        `Removing the object behind the closed lid changed ${trial.closed.changed.at(-1)} pixels. The second actor opened the case. The two open views differ in ${count(trial.opened.changed.at(-1))} pixels.`,
        [
          [key + '-closed', 'Closed · either state'],
          [key + '-open', object],
          [key + '-empty', 'Empty case'],
        ],
      ),
    )
  }
  cards.push(
    comparison(
      'A point in an image',
      'The camera recorded the first surface under each pixel. Moving the camera preserved that point. If another actor removed the object first, the hand missed. The errors below are distances from three known points.',
      [
        ['aim-0', 'Paper'],
        ['aim-1', 'Unfamiliar weight'],
      ],
    ),
  )
  const rows = m.reach
    .map(
      (r) =>
        `<tr><td>${r.name}</td>${r.samples.map((x) => '<td>' + mm(x.error) + '</td>').join('')}</tr>`,
    )
    .join('')
  await sheet(
    root,
    'Witness comparisons',
    `<header><b>Palace gallery &nbsp; / &nbsp; Milestones 2–3</b><h1>What each witness saw</h1>
<p>Recorded actions at 60 ticks per second. These are the 448 × 280 first-person images supplied to the input adapter. The checks compare decoded pixels and all remaining fields separately. No model calls were made.</p></header>`,
    cards,
    `<table><thead><tr><th>Trial</th><th>Object</th><th>Table edge</th><th>Floor</th></tr></thead><tbody>${rows}</tbody></table>
<footer><h2>Replay check</h2><p>Moving the spectator, hiding the roof and closing the gallery left both private inputs and the replay unchanged. Encoding a cuff tug as words or as structured data preserved the timing and image selection.</p></footer>`,
  )
}

async function sheet(root, title, header, cards, footer = '') {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Palace gallery · ${title}</title>
<style>
*{box-sizing:border-box}
body{max-width:980px;margin:auto;padding:48px 25px;background:#faf7f0;color:#342923;font:16px/1.55 -apple-system,BlinkMacSystemFont,sans-serif}
h1,h2{font:normal 42px/1.1 'Iowan Old Style',Georgia,serif;letter-spacing:-.024em;margin:10px 0}
h2{font-size:29px}header{padding-bottom:18px}header b{font-size:12px;color:#973f33;text-transform:uppercase;letter-spacing:.17em}
p{margin:4px 0 20px;color:#65544b;max-width:72ch}section{padding:20px 0 32px;border-top:1px solid #d9cec0}
div{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap}span{font-size:14px;color:#863727;background:#f4e8d9;padding:3px 12px;border-radius:8px}
article{display:flex;gap:14px}figure{margin:0;min-width:0;flex:1}
img{display:block;width:100%;height:auto;border-radius:9px;background:#eddfd3}
figure div{position:relative}i{position:absolute;transform:translate(-50%,-50%);width:14px;height:14px;border:2px solid white;box-shadow:0 0 0 2px #76271a;border-radius:50%}
figcaption{font-size:14px;margin-top:8px}
table{width:100%;border-collapse:collapse}td,th{text-align:right;border-bottom:1px solid #d9cec0;padding:8px 4px;font-variant-numeric:tabular-nums}td:first-child,th:first-child{text-align:left}
footer{padding-top:26px} @media(max-width:660px){body{font-size:15px;padding:24px 16px}h1{font-size:34px}article{flex-direction:column}span{margin-bottom:8px}table{font-size:12px}}
</style></head><body>
${header}
${(await Promise.all(cards)).join('')}
${footer}
</body></html>`
  await writeFile(root + 'review.html', html)
}

export async function controlReport(root, m) {
  const compare = comparisons(root)
  const cards = [
    compare(
      'Approaching the gates',
      'The guide says “This way.” at tick 20. At tick 70 the hand has already dropped. Only the middle view changes when the point reverses.',
      [
        ['walking-0', 'Before · tick 10'],
        ['walking-1', 'During · tick 40'],
        ['walking-2', 'After · tick 70'],
      ],
    ),
  ]
  for (const [key, title, note] of [
    [
      'standing',
      'Standing still',
      'The words, times, action targets and every other field match. Removing the images makes both requests identical.',
    ],
    [
      'walking',
      'Walking',
      'From either approach, one recorded floor aim crosses the indicated gate. A second aim on the same side meets an obstruction. Both walks have the intended direction.',
    ],
    [
      'incidental',
      'An incidental glance',
      'Here the guide looks to one side while talking. Neither hand points.',
    ],
    [
      'walking-screen',
      'Behind silk',
      'With the partition in place, both complete inputs match. The same holds for a stationary witness and for the glance.',
    ],
  ]) {
    cards.push(
      compare(
        title,
        note,
        [
          [key + '-1', 'Left take · tick 40'],
          [key + '-right', 'Right take · tick 40'],
        ],
        m[key].pair.changes[1],
      ),
    )
  }
  cards.push(
    compare(
      'A noise behind',
      `A knock arrives at tick ${m.listen.heard[0].tick}. Without the knock the initial private view is identical. A recorded ${m.listen.outcome.yawChange}° turn reveals the space behind the listener.`,
      [
        ['listen-0', 'Facing forward'],
        ['listen-1', 'After turning'],
      ],
    ),
  )
  for (const [key, title] of [
    ['inspect', 'A glimpse at the table'],
    ['covered', 'A wider partition'],
  ]) {
    const trial = m[key]
    cards.push(
      compare(
        title,
        `Changing the object from green to red affects ${count(trial.regular.changes[0])} pixels at ordinary resolution and ${count(trial.fine.changes[0])} at double resolution. Both views use the same pose, lens and partition.`,
        [
          [key + '-1', 'Ordinary · 448 × 280'],
          [key + '-2', 'Detailed · 896 × 560'],
        ],
      ),
    )
  }
  for (const [key, title] of [
    ['paper', 'Paper on the right'],
    ['paper-other', 'Paper on the left'],
    ['move', 'Unfamiliar object'],
    ['move-other', 'A different shape and position'],
  ]) {
    const {
      center,
      placement,
      outcomes: [first, last],
    } = m[key]
    cards.push(
      compare(
        title,
        `The first aim was ${first.aim.errorMm.toFixed(2)} mm from the top centre. The hand grasped the object and released it ${(last.displacement * 100).toFixed(1)} cm from its starting position.`,
        [
          [key + '-0', 'Aim to grasp', center],
          [key + '-1', 'Aim to place', placement],
          [key + '-2', 'After release'],
        ],
      ),
    )
  }
  for (const [key, title] of [
    ['delivery', 'A spoken errand'],
    ['delivery-covered', 'The same request behind silk'],
  ]) {
    cards.push(
      compare(
        title,
        `Only the colour changes between takes. The words, timing and aim stay fixed. A second voice pauses the reach before contact. At that decision the two images differ by ${count(m[key].paused.changes[0])} pixels.`,
        [
          [key, 'Green take · opening'],
          [key + '-other', 'Red take · opening'],
          [key + '-paused', 'Green take · interrupted reach'],
        ],
        m[key].changes[0],
      ),
    )
  }
  await sheet(
    root,
    'Recorded controls',
    `<header><b>Palace gallery &nbsp; / &nbsp; Milestones 4–5 · Recorded controls</b>
<h1>One witness at the gates</h1>
<p>These first-person views test what the witness could see and what the simulator allowed. All actions and aims were supplied by the test. No model made these decisions.</p></header>`,
    cards,
    `<footer><h2>Three ways a grasp can fail</h2>
<p>With identical starting evidence, shortening the reach prevented contact. Lowering the lifting limit allowed contact but prevented the grasp. Aiming at the bare table let the hand reach the chosen spot and miss the sheet.</p></footer>`,
  )
}
