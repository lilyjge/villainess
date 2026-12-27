// Locate the largest connected patch of saturated crimson in the eye image.
function crimson({ width: w, height: h }, pixels) {
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < mask.length; i++) {
    const j = i * 4,
      r = pixels[j],
      g = pixels[j + 1],
      b = pixels[j + 2]
    if (r > 85 && r > 6 * g && b > g + 4 && b < r * 0.42) mask[i] = 1
  }
  let largest = 12,
    center = null
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const queue = [i]
    mask[i] = 0
    let x = 0,
      y = 0
    for (const p of queue) {
      x += p % w
      y += Math.floor(p / w)
      for (const n of [p - 1, p + 1, p - w, p + w]) {
        if (mask[n] && Math.abs((n % w) - (p % w)) <= 1) {
          mask[n] = 0
          queue.push(n)
        }
      }
    }
    if (queue.length > largest) {
      largest = queue.length
      center = [Math.round(x / largest), Math.round(y / largest)]
    }
  }
  return center
}
function choose({ skill }, view, pixels) {
  const pixel = crimson(view, pixels)
  if (!pixel) return null
  const hand = pixel[0] < view.width / 2 ? 'left' : 'right'
  if (skill === 'pick' && view.body.hands[hand] === 'empty') return { use: 'reach', pixel, hand }
  if (skill === 'near') return { use: 'approach', gap: 0.47, pixel }
  return null
}
