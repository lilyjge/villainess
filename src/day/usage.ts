import type { Tape } from './tape.ts'

// Budgeting example calibrated to the five-person Qing session. Includes
// the two initial image probes. The call ceiling is the hard constraint.
export function forecast(people: number, seconds: number, gap: number, cap: number) {
  const turns = people * Math.ceil(seconds / gap)
  const calls = Math.min(cap, 2 + Math.ceil(turns * 1.15))
  return {
    turns,
    calls,
    thousand: Math.round(3.4 * calls),
    storage: Math.ceil((people * seconds * 1.3) / 10) * 10,
    limited: cap < turns + 2,
  }
}

export function receipts(tape?: Tape) {
  const u = tape?.usage
  const summary = document.getElementById('cost')!
  const detail = document.getElementById('spend') as HTMLDetailsElement
  const rows = detail.querySelector('tbody')!
  detail.hidden = true
  detail.open = false
  rows.replaceChildren()
  if (!tape || !u?.model || u.model === 'recorded') {
    summary.textContent = 'No subscription calls in this mode.'
    return
  }
  const count = (n: number) => n.toLocaleString()
  summary.textContent = [
    count(u.attempts) + ' recorded requests',
    count(u.retries) + ' retries',
    count(u.images) + ' images',
    count(u.tokens) + ' reported tokens',
    u.unreported ? count(u.unreported) + ' missing reports' : '',
    u.medianMs ? (u.medianMs / 1000).toFixed(1) + 's median' : '',
    u.p90Ms ? (u.p90Ms / 1000).toFixed(1) + 's p90' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  if (!Array.isArray(u.residents) || !u.residents.length) return
  const add = (...values: string[]) => {
    const row = document.createElement('tr')
    for (const value of values) {
      const cell = document.createElement('td')
      cell.textContent = value
      row.append(cell)
    }
    rows.append(row)
  }
  for (const r of u.residents) {
    add(
      tape.cast[r.seat].role,
      count(r.attempts),
      count(r.followups),
      count(r.retries),
      count(r.images),
      count(r.tokens),
    )
  }
  if (u.checks?.attempts) {
    add(
      'Checks',
      count(u.checks.attempts),
      '—',
      count(u.checks.retries),
      count(u.checks.images),
      count(u.checks.tokens),
    )
  }
  const split =
    u.inputTokens != null && u.outputTokens != null
      ? count(u.inputTokens) + ' input · ' + count(u.outputTokens) + ' output. '
      : ''
  detail.querySelector('p')!.textContent =
    split +
    'Calls include follow-ups after private reads and retries. Playback makes no new requests.'
  detail.hidden = false
}
