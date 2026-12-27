import { readFile } from 'node:fs/promises'

// A separate offline browser context receives only the current sensory packet.
// Reload between commands so an operator can revise a skill without resetting the body.
export async function controller(browser) {
  const mind = await browser.newPage({ offline: true })
  await mind.setContent(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:">`,
  )
  return async (input, view) => {
    const source = await readFile('room/skills.js', 'utf8')
    await mind.evaluate('window.choose=(()=>{' + source + ';return choose})()')
    return await mind.evaluate(
      async ([request, view]) => {
        const image = new Image()
        image.src = view.png
        await image.decode()
        const ctx = new OffscreenCanvas(view.width, view.height).getContext('2d')
        ctx.drawImage(image, 0, 0)
        return window.choose(request, view, ctx.getImageData(0, 0, view.width, view.height).data)
      },
      [input, view],
    )
  }
}
