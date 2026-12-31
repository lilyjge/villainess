// Render recorded ticks from the same offline viewer. Paired shots use
// independent simulations and a common clock, camera and measurement.
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { offline, out } from '../tests/body-page.mjs'
import { baseRate, hz } from '../src/physical/schema.ts'
const preview = process.argv.includes('--preview')
const width = preview ? 960 : 1920,
  height = (width * 9) / 16
const close = { eye: [-1.24, 1.58, 0.63], look: [0, 1.19, 0.5] }
const shots = [
  {
    scenes: ['Pass a loaded tray'],
    from: 0,
    frames: 80,
    step: 2,
    title: 'Passing a loaded tray',
    note: 'Two people, a wooden tray and a loose cylinder.',
    eye: [-2.32, 1.53, 1.22],
    look: [0, 1.24, 0.5],
    measure: 'lift',
  },
  {
    scenes: ['Pass a loaded tray'],
    from: 160,
    frames: 129,
    title: 'Four hands on the rails',
    note: 'The woman in teal takes the weight as the woman in lilac lets go.',
    ...close,
    measure: 'lift',
  },
  {
    scenes: ['Pass a loaded tray'],
    from: 145,
    frames: 120,
    layer: 'solids',
    title: 'Inside the grip',
    note: 'Red arrows show equal and opposite forces. The rails stay free to slip.',
    eye: [-0.97, 1.49, 0.51],
    look: [0, 1.17, 0.5],
    measure: 'contacts',
  },
  {
    scenes: ['Early release'],
    from: 120,
    frames: 120,
    title: 'Letting go too soon',
    note: 'Only the timing of the first release changes.',
    ...close,
    measure: 'lift',
  },
  {
    scenes: ['Rough cylinder', 'Polished cylinder'],
    from: 130,
    frames: 148,
    labels: ['Rough surface', 'Polished surface'],
    title: 'The same squeeze on two surfaces',
    note: 'Each cylinder weighs 1.25 kg. The smoother one slips through the grip.',
    eye: [-0.81, 1.36, 0.76],
    look: [-0.17, 1.14, 0.39],
    measure: 'lift',
  },
  {
    scenes: ['Flat block'],
    from: 105,
    frames: 130,
    step: 2,
    title: 'Changing the shape',
    note: 'The same opposing pads lift a flat block and release it over the desk.',
    eye: [-0.64, 1.36, 0.79],
    look: [-0.17, 1.135, 0.39],
    measure: 'lift',
  },
  {
    scenes: ['Carry a tray', 'Unstable tray'],
    labels: ['150 g load', '4 kg slippery load'],
    from: 34,
    frames: 160,
    step: 2,
    title: 'A sideways step',
    note: 'Both cylinders tip as the trays land. Each can roll independently of its tray.',
    eye: [0.45, 1.49, 1.92],
    look: [0.12, 1.11, 0.37],
    measure: 'cargo',
  },
  {
    scenes: ['Unstable tray', 'Unstable tray · earlier friction'],
    labels: ['NoSlip on  ·  ratio 10', 'NoSlip off  ·  ratio 5'],
    from: 166,
    frames: 193,
    title: 'How contact drift changes a grip',
    note: 'Same 4 kg cylinder, materials and inputs. With the earlier solver settings it falls off.',
    eye: [0.52, 1.43, 1.92],
    look: [0.12, 1.02, 0.37],
    measure: 'cargo',
  },
  {
    scenes: ['Unstable tray · earlier friction', 'Unstable tray · earlier friction'],
    labels: ['720 Hz base', '1,440 Hz base'],
    rates: [720, 1440],
    from: 269,
    frames: 96,
    title: 'A glancing contact changes the roll',
    note: 'Earlier friction settings. Only the 720 Hz run registers a toe impact.',
    eye: [2.43, 0.81, -2.18],
    look: [0.19, 0.54, 0.21],
    layer: 'solids',
    measure: 'lateral',
  },
  {
    scenes: ['Resisted push', 'Slick floor'],
    labels: ['Dry floor', 'Slick floor'],
    from: 17,
    frames: 155,
    title: 'When the footing slips',
    note: 'The hand pushes a 6 kg block. On slick footing, the body slides back.',
    eye: [-3.93, 1.17, 0.54],
    look: [-0.12, 0.72, 0.32],
    measure: 'push',
  },
  {
    scenes: ['Loose pusher', 'Jammed leaf'],
    labels: ['Clear track', 'Obstructed track'],
    from: 15,
    frames: 155,
    title: 'A loose block as a tool',
    note: 'The hand moves a sliding screen. A second block limits its travel.',
    eye: [0.29, 1.52, 2.61],
    look: [0.2, 1.3, 0.39],
    measure: 'rail',
  },
  {
    scenes: ['Hinged lid', 'Blocked lid'],
    labels: ['Clear hinge', 'Overhead stop'],
    from: 0,
    frames: 112,
    step: 2,
    title: 'Opening a lid from below',
    note: 'The wrist rises against the lid. Gravity brings the lid back down.',
    eye: [-0.94, 1.38, 0.52],
    look: [-0.17, 1.21, 0.38],
    measure: 'lid',
  },
  {
    scenes: ['Rolling and sticking'],
    from: 0,
    frames: 125,
    title: 'Rolling down the same slope',
    note: 'The sphere outruns the cylinder. Static friction holds the cube in place.',
    eye: [1.26, 1.94, 3.49],
    look: [0, 0.97, 0.72],
    measure: 'roll',
  },
  {
    scenes: ['Light impact', 'Heavy impact'],
    labels: ['1 kg sphere', '20 kg sphere'],
    from: 0,
    frames: 133,
    title: 'A ball in flight',
    note: 'The balls start at the same velocity. Recovery stepping is off on both sides.',
    eye: [-4.86, 1.58, -1.56],
    look: [0, 0.7, -0.63],
    measure: 'hip',
  },
  {
    scenes: ['Recovery step', 'No recovery'],
    labels: ['Step enabled', 'Step disabled'],
    from: 24,
    frames: 155,
    title: 'Catching a fall',
    note: 'Both bodies receive a 560 N push for 0.1 seconds. Both have the same upright aid.',
    eye: [3.95, 2.13, 1.41],
    look: [0, 0.68, 2.02],
    measure: 'hip',
  },
  {
    scenes: ['Sit and rise'],
    from: 0,
    frames: 155,
    step: 2,
    title: 'From feet to seat',
    note: 'The pelvis comes to rest on the bench before the legs extend again.',
    eye: [-3.16, 1.23, 1.84],
    look: [0, 0.79, -0.09],
    measure: 'hip',
  },
  {
    scenes: ['Moon gate', 'Blocked passage'],
    labels: ['Open gate', 'Blocked gate'],
    from: 0,
    frames: 272,
    step: 2,
    title: 'Carrying through the moon gate',
    note: 'Both take the same steps, pause, then resume. Only one passes through.',
    eye: [3.49, 1.52, -6.97],
    look: [1.68, 0.83, -10.55],
    measure: 'passage',
  },
]

// This function runs in offline Chromium. Keep each left take as JPEGs to
// bound GPU memory while the matching right take is being simulated.
function prepare({ width, height, baseRate, hz }) {
  palace.film(true)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.scale(width / 1920, width / 1920)
  const left = new Map()
  const ivory = '#fffaf0',
    gold = '#ffdf9c'
  const print = (text, x, y, font, color = ivory, align = 'left') => {
    ctx.font = font
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(text, x, y)
  }
  const shade = (start, end, amount) => {
    const g = ctx.createLinearGradient(0, start, 0, end)
    g.addColorStop(0, 'rgba(17,12,11,' + amount + ')')
    g.addColorStop(1, 'rgba(17,12,11,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, Math.min(start, end), 1920, Math.abs(start - end))
  }
  const mono = '500 26px Menlo,monospace'
  const mm = (x) => Math.round(x * 1000) + ' mm'
  function reading(w, id) {
    const dy = (i) => w.at('loose' + i)[1] - w.fixture.objects[i].at[1]
    switch (id) {
      case 'contacts': {
        const ids = w.model.geom_bodyid,
          id = w.body('loose0')
        return (
          w.contacts.filter((c) => (ids[c.a] === id || ids[c.b] === id) && c.force > 1).length +
          ' tray contacts over 1 N'
        )
      }
      case 'lift':
        return 'Rise  ' + mm(dy(0))
      case 'cargo':
        return 'Height  ' + mm(w.at('loose1')[1])
      case 'lateral':
        return 'Cylinder X  ' + mm(w.at('loose1')[0])
      case 'push':
        return 'Travel  ' + mm(w.at('loose0')[2] - w.fixture.objects[0].at[2])
      case 'rail':
        return 'Travel  ' + mm(w.joint('leaf0'))
      case 'lid':
        return 'Angle  ' + Math.round((w.joint('lid0') * 180) / Math.PI) + '°'
      case 'hip':
        return 'Hip  ' + w.at('p0_Hips')[1].toFixed(2) + ' m'
      case 'roll':
        return 'Ball drop  ' + mm(-dy(0))
      case 'passage':
        return 'Travel  ' + (w.fixture.people[0].z - w.at('p0_Hips')[2]).toFixed(2) + ' m'
    }
  }
  window.beginShot = ({ shot, side }) => {
    const p = palace
    const study = p.study(shot.scenes[side])
    if (shot.from + (shot.frames - 1) * (shot.step ?? 1) > study.duration)
      throw Error('Shot exceeds study')
    const rate = shot.rates?.[side] ?? baseRate
    p.load(study, { rate }, shot.from)
    p.frame('Scene', shot.layer)
    const lens = p.lens
    lens.resize(width / shot.scenes.length, height)
    lens.camera.position.fromArray(shot.eye)
    lens.controls.target.fromArray(shot.look)
    if (p.run.w.spec.substeps * hz !== rate) throw Error('Rebuild Body.html for this solver')
    window.take = async (index) => {
      const { run } = p
      const tick = shot.from + index * (shot.step ?? 1)
      run.advance(tick - run.w.tick, Infinity)
      lens.draw(run.w)
      const meter = reading(run.w, shot.measure)
      const img = lens.renderer.domElement
      if (shot.scenes.length === 2 && !side) {
        left.set(index, { jpeg: img.toDataURL('image/jpeg', 0.98), meter })
        return null
      }
      let first
      if (side) {
        first = left.get(index)
        const half = new Image()
        half.src = first.jpeg
        await half.decode()
        ctx.drawImage(half, 0, 0, 960, 1080)
        ctx.drawImage(img, 960, 0, 960, 1080)
        ctx.fillStyle = '#ffefcd'
        ctx.fillRect(959, 0, 2, 1080)
        left.delete(index)
      } else ctx.drawImage(img, 0, 0, 1920, 1080)
      shade(0, 185, 0.77)
      shade(1080, 782, 0.89)
      if (side) {
        for (const [k, label] of shot.labels.entries()) {
          print(label, 56 + k * 960, 71, '600 34px -apple-system,Arial')
          print(k ? meter : first.meter, 904 + k * 960, 70, mono, gold, 'right')
        }
      } else {
        print(
          'A LIVING PALACE     /     MOTION STUDIES',
          64,
          67,
          '600 24px -apple-system,Arial',
          gold,
        )
        print(meter, 1856, 67, mono, ivory, 'right')
      }
      print(shot.title, 62, 962, '54px Georgia,serif')
      print(shot.note, 64, 1018, '30px -apple-system,Arial')
      print(shot.step === 2 ? 'Real time' : 'Half speed', 1856, 954, mono, gold, 'right')
      print((tick / hz).toFixed(2) + ' s', 1856, 1014, mono, ivory, 'right')
      return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
  }
}

const file = out + 'motion.mp4'
if (preview) await mkdir(out + 'preview', { recursive: true })
await offline(
  async (page) => {
    await page.evaluate(prepare, { width, height, baseRate, hz })
    const encoder = preview
      ? null
      : spawn(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            '30',
            '-c:v',
            'mjpeg',
            '-i',
            '-',
            '-an',
            '-c:v',
            'libx264',
            '-threads',
            '2',
            '-crf',
            '16',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            file,
          ],
          { stdio: ['pipe', 'inherit', 'inherit'] },
        )
    const exit = encoder && once(encoder, 'close')
    let count = 0
    try {
      for (const [i, shot] of shots.entries()) {
        console.log(i + 1, shot.title)
        const frames = preview
          ? [0, Math.floor(shot.frames * 0.54), shot.frames - 1]
          : Array.from({ length: shot.frames }, (_, n) => n)
        for (const side of shot.scenes.keys()) {
          await page.evaluate((args) => window.beginShot(args), { shot, side })
          for (const frame of frames) {
            const jpeg = await page.evaluate((n) => window.take(n), frame)
            if (jpeg === null) continue
            const bytes = Buffer.from(jpeg, 'base64')
            if (preview)
              await writeFile(
                out + 'preview/' + (i + 1) + '-' + frames.indexOf(frame) + '.jpg',
                bytes,
              )
            else if (!encoder.stdin.write(bytes)) await once(encoder.stdin, 'drain')
            count++
          }
        }
      }
    } finally {
      encoder?.stdin.end()
      if (exit && (await exit)[0] !== 0) throw Error('Encoder failed')
    }
    console.log(
      preview
        ? count + ' stills'
        : file + ' · ' + count + ' frames · ' + (count / 30).toFixed(2) + ' s',
    )
  },
  width,
  height,
)
