// A local, portable inspection sheet from the same exact PNGs as the assertions.
// Only successful runs reach this writer. It never renders an inferred view.
import { readFile, writeFile } from 'node:fs/promises'

const root = 'test-results/senses/'
const mm = (n) => (1000 * n).toFixed(2) + ' mm'
const count = (n) => n.toLocaleString('en-US')
async function picture(name, caption) {
  const png = await readFile(root + name + '.png', 'base64')
  return `<figure><img width="448" height="280" alt="${caption}" src="data:image/png;base64,${png}"><figcaption>${caption}</figcaption></figure>`
}
async function comparison(title, description, frames, changed) {
  const label = changed === undefined ? '' : `<span>${count(changed)} changed pixels</span>`
  return `<section><div><h2>${title}</h2>${label}</div><p>${description}</p>
  <article>${(await Promise.all(frames.map((args) => picture(...args)))).join('')}</article></section>`
}

export async function report(m) {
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
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Palace gallery · Witness comparisons</title>
<style>
*{box-sizing:border-box}
body{max-width:980px;margin:auto;padding:48px 25px;background:#faf7f0;color:#342923;font:16px/1.55 -apple-system,BlinkMacSystemFont,sans-serif}
h1,h2{font:normal 42px/1.1 'Iowan Old Style',Georgia,serif;letter-spacing:-.024em;margin:10px 0}
h2{font-size:29px}header{padding-bottom:18px}header b{font-size:12px;color:#973f33;text-transform:uppercase;letter-spacing:.17em}
p{margin:4px 0 20px;color:#65544b;max-width:72ch}section{padding:20px 0 32px;border-top:1px solid #d9cec0}
div{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap}span{font-size:14px;color:#863727;background:#f4e8d9;padding:3px 12px;border-radius:8px}
article{display:flex;gap:14px}figure{margin:0;min-width:0;flex:1}
img{display:block;width:100%;height:auto;border-radius:9px;background:#eddfd3}
figcaption{font-size:14px;margin-top:8px}
table{width:100%;border-collapse:collapse}td,th{text-align:right;border-bottom:1px solid #d9cec0;padding:8px 4px;font-variant-numeric:tabular-nums}td:first-child,th:first-child{text-align:left}
footer{padding-top:26px} @media(max-width:660px){body{font-size:15px;padding:24px 16px}h1{font-size:34px}article{flex-direction:column}span{margin-bottom:8px}table{font-size:12px}}
</style></head><body>
<header><b>Palace gallery &nbsp; / &nbsp; Milestones 2–3</b><h1>What each witness saw</h1>
<p>Recorded actions at 60 ticks per second. These are the 448 × 280 first-person images supplied to the input adapter. The checks compare decoded pixels and all remaining fields separately. No model calls were made.</p></header>
${(await Promise.all(cards)).join('')}
<table><thead><tr><th>Trial</th><th>Object</th><th>Table edge</th><th>Floor</th></tr></thead><tbody>${rows}</tbody></table>
<footer><h2>Replay check</h2><p>Moving the spectator, hiding the roof and closing the gallery left both private inputs and the replay unchanged. Encoding a cuff tug as words or as structured data preserved the timing and image selection.</p></footer>
</body></html>`
  await writeFile(root + 'review.html', html)
}
