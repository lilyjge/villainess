import type { Person } from '../content/setting.ts'

const rows = document.querySelector<HTMLElement>('#stayRows')!
const add = document.querySelector<HTMLSelectElement>('#addStay')!
const join = document.querySelector<HTMLInputElement>('#joinWalks')!
const social = document.querySelector<HTMLSelectElement>('#socialPreference')!
const caption = document.querySelector<HTMLElement>('#stays summary')!

// A draft keeps incompatible plans visible for correction on a new layout.
export function editStays(person: Person, known: string[]) {
  social.value = person.socialPreference ?? ''
  social.onchange = () => {
    const value = social.value
    if (value === 'company' || value === 'quiet') person.socialPreference = value
    else delete person.socialPreference
  }
  join.checked = person.joinWalks === true
  join.onchange = () => {
    if (join.checked) person.joinWalks = true
    else delete person.joinWalks
  }
  const plans = person.stays ?? []
  const free = known.filter((name) => !plans.some((s) => s.place === name))
  caption.textContent = 'Local visits' + (plans.length ? ' · ' + plans.length : '')
  add.replaceChildren(new Option('Add a known place…', ''), ...free.map((n) => new Option(n, n)))
  add.disabled = !free.length || plans.length >= 100
  add.onchange = () => {
    if (!add.value) return
    person.stays = [...plans, { place: add.value, seconds: 15 }]
    editStays(person, known)
    rows.querySelector<HTMLInputElement>(':scope > div:last-child input')?.focus()
  }
  rows.replaceChildren(
    ...plans.map((plan) => {
      const row = document.createElement('div')
      const place = document.createElement('strong')
      place.textContent = plan.place
      if (!known.includes(plan.place)) place.textContent += ' · unavailable'
      function duration(label: string, key: 'seconds' | 'againAfter') {
        const field = document.createElement('label')
        const input = document.createElement('input')
        input.setAttribute('aria-label', plan.place + ' · ' + label)
        input.type = 'number'
        input.min = '1'
        input.max = '3600'
        input.required = key === 'seconds'
        input.value = String(plan[key] ?? '')
        if (!input.required) input.placeholder = 'Once'
        input.oninput = () => {
          if (key === 'againAfter' && !input.value) delete plan.againAfter
          else plan[key] = input.valueAsNumber
        }
        field.append(label, input)
        return field
      }
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.textContent = 'Remove'
      remove.setAttribute('aria-label', 'Remove visit to ' + plan.place)
      remove.onclick = () => {
        person.stays = plans.filter((s) => s !== plan)
        if (!person.stays.length) delete person.stays
        editStays(person, known)
        add.focus()
      }
      row.append(
        place,
        duration('Stay (s)', 'seconds'),
        duration('Revisit after (s)', 'againAfter'),
        remove,
      )
      return row
    }),
  )
}
