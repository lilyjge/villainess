// Hold the recipient's exact head, time, occluders and lighting fixed. Compare
// the delivered picture with no gesture, then with the opposite hand or gaze.
// This measures an opportunity to see a difference, never recognition or intent.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function measure(page, root) {
  const json = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'))
  const { trials, model } = await json('timeline.json')
  const evidence = {}
  for (const t of trials.filter((t) => ['gates', 'bow'].includes(t.task))) {
    const witness = t.actors[0]
    const { moments } = await json(t.archive)
    const states = new Map(moments.map((m) => [m.state.tick, m.state]))
    const poses = new Map(witness.history.filter((h) => h.src).map((h) => [h.frame, h]))
    const sent = new Set(witness.calls.flatMap((c) => c.packet.images.map((i) => i.frame)))
    const frames = []
    for (const frame of sent) {
      const im = poses.get(frame)
      const state = states.get(im.tick)
      assert(state, 'Missing original pose')
      const guide = state.people[1]
      const command = (guide.recovery?.active ?? guide.active)?.command
      if (!['point', 'bow'].includes(command?.action)) continue
      const { png, motionPixels, detailPixels } = await page.evaluate(
        async ({ initial, state, frame }) => {
          async function draw(variant) {
            eyes.arrange(initial)
            eyes.read(initial, initial.people[0], 1)
            const pose = structuredClone(state)
            const person = pose.people[1]
            const c = (person.recovery?.active ?? person.active).command
            if (variant === 'rest') {
              delete person.recovery
              person.active = null
            } else if (variant === 'reverse') {
              if (c.action === 'bow') c.lowerEyes = !c.lowerEyes
              else c.hand = c.hand === 'left' ? 'right' : 'left'
            }
            const { png } = eyes.read(pose, pose.people[0], frame)
            const image = new Image()
            image.src = png
            await image.decode()
            const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
            ctx.drawImage(image, 0, 0)
            const rgba = ctx.getImageData(0, 0, image.width, image.height).data.buffer
            return { png, pixels: new Uint32Array(rgba) }
          }
          const actual = await draw('actual')
          const changed = ({ pixels }) =>
            actual.pixels.reduce((n, pixel, i) => n + Number(pixel !== pixels[i]), 0)
          return {
            png: actual.png,
            motionPixels: changed(await draw('rest')),
            detailPixels: changed(await draw('reverse')),
          }
        },
        { initial: moments[0].state, state, frame },
      )
      const original = await readFile(join(root, im.src))
      assert(original.equals(Buffer.from(png.split(',')[1], 'base64')), 'Different private image')
      frames.push({ frame, tick: im.tick, command, motionPixels, detailPixels })
    }
    if (model === 'recorded') {
      const mask = t.name.includes('silk')
      assert(frames.some((f) => f.tick === 40))
      assert.equal(
        frames.some((f) => f.motionPixels > 0),
        !mask || t.task === 'bow',
      )
      assert.equal(
        frames.some((f) => f.detailPixels > 0),
        !mask,
      )
    }
    evidence[t.name] = { calls: witness.calls.map((c) => c.digest), frames }
    console.log(
      t.name,
      frames.map((f) => [f.tick, f.motionPixels, f.detailPixels]),
    )
  }
  await writeFile(join(root, 'visibility.json'), JSON.stringify(evidence, null, 2) + '\n')
}
