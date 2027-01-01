import type { Cord } from './schema.ts'

// Equal inertia and geometry in the flexible and rigid comparisons. Each
// body frame sits at the start of its capsule. Adjacent links meet at that
// frame and are excluded by the native parent filter. Distant links collide.
export const linkName = (strand: number, index: number) => 'cord' + strand + '_' + index
export function strand(c: Cord, strand: number) {
  const {
    length,
    links,
    radius,
    kg,
    at,
    yaw = 0,
    mu = 0.8,
    damping = 0.00065,
    stiffness = 0.0008,
  } = c
  const span = length / links
  if (
    !Number.isInteger(links) ||
    links < 2 ||
    links > 64 ||
    at.length !== 3 ||
    ![...at, yaw, length, kg, radius, mu, damping, stiffness].every(Number.isFinite) ||
    radius <= 0 ||
    span <= 2 * radius ||
    kg <= 0 ||
    mu < 0 ||
    damping < 0 ||
    stiffness < 0
  )
    throw Error('Invalid strand')
  const rows: string[] = []
  for (let i = 0; i < links; i++) {
    const name = linkName(strand, i)
    const placement = i
      ? 'pos="' + span + ' 0 0"'
      : 'pos="' + at.join(' ') + '" axisangle="0 1 0 ' + yaw + '"'
    const joint = !i
      ? '<freejoint name="' + name + '"/>'
      : c.rigid
        ? ''
        : '<joint type="ball" name="' +
          name +
          '" damping="' +
          damping +
          '" stiffness="' +
          stiffness +
          '" armature="' +
          (kg / links) * radius * radius * 2 +
          '" range="0 1.55" solreflimit=".006 1"/>'
    rows.push(
      `<body name="${name}" ${placement}>${joint}<geom name="${name}" type="capsule" fromto="0 0 0 ${span} 0 0" size="${radius}" mass="${kg / links}" friction="${mu} .0008 .0001" condim="4" solref=".0045 1"/>`,
    )
  }
  return rows.join('') + '</body>'.repeat(links)
}
