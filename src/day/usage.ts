import type { Tape } from './tape.ts'
import estimates from './estimates.json' with { type: 'json' }

export const { imageCheck, decision } = estimates

// Approximate planning range, not a bound. See docs/day.md for the earlier
// receipt distribution, two image probes and the new text-size adjustment.
export function forecast(people: number, seconds: number, gap: number, cap: number, local = 0) {
  const turns = (people - local) * Math.ceil(seconds / gap)
  const calls = turns > 0 ? Math.min(cap, 2 + Math.ceil(turns * 1.15)) : 0
  const checks = Math.min(calls, 2)
  const billed = calls - checks
  return {
    turns,
    calls,
    // New decisions can overlap before the first replies arrive. Allow
    // room for both probes and every model-controlled resident at once.
    openingK: turns
      ? Math.ceil((2 * imageCheck.high + (people - local) * decision.high) / 1000)
      : 0,
    lowK: Math.floor((imageCheck.low * checks + decision.low * billed) / 1000),
    highK: Math.ceil((imageCheck.high * checks + decision.high * billed) / 1000),
    storage: Math.ceil((people * seconds * 1.3) / 10) * 10,
    limited: turns > 0 && cap < turns + 2,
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
    summary.textContent =
      'No subscription calls in this mode.' +
      (u?.targetTokens
        ? ' Simulated token target ' +
          u.targetTokens.toLocaleString() +
          ' · ' +
          (u.reservedTokens ?? 0).toLocaleString() +
          ' estimated.'
        : '')
    return
  }
  const count = (n: number) => n.toLocaleString()
  summary.textContent = [
    count(u.attempts) + ' recorded requests',
    count(u.retries) + ' retries',
    count(u.images) + ' images',
    count(u.tokens) + ' reported tokens',
    u.targetTokens ? count(u.targetTokens) + ' token target' : '',
    u.reservedTokens ? count(u.reservedTokens) + ' reserved for missing or pending reports' : '',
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
  for (const profile of tape.cast)
    if (profile.routine) add(profile.role + ' · Local', '0', '—', '—', '—', '0')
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
