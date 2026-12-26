import type { Tape } from './tape.ts'

type Entry = {
  id: string
  date: string
  title?: string
  first: string
  people: number
  seconds: number
  agents: boolean
  attempts: number
  tokens?: number
}

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

export function library(open: (recording: Tape, download?: string) => void) {
  const dialog = element<HTMLDialogElement>('library')
  const picker = element('open')
  const file = element<HTMLInputElement>('file')
  const status = element('libraryStatus')
  const list = element('savedDays')
  const type = [
    element<HTMLButtonElement>('savedAgents'),
    element<HTMLButtonElement>('savedRehearsals'),
  ]
  let catalog: Entry[] = []
  let generation = 0

  const local = !!document.querySelector('meta[name="local-court"]')
  element('openLabel').hidden = !local
  file.onchange = async () => {
    const selected = file.files?.[0]
    if (!selected) return
    try {
      open(JSON.parse(await selected.text()))
    } catch {
      alert('Could not open this recording. Choose day.json from a court session.')
    } finally {
      file.value = ''
    }
  }
  if (!local) {
    picker.onclick = () => file.click()
    return dialog
  }
  picker.title = 'Saved recordings'
  dialog.onclose = () => {
    generation++
  }
  element('closeLibrary').onclick = () => dialog.close()
  element('importDay').onclick = () => {
    dialog.close()
    file.click()
  }

  async function choose(row: Entry) {
    const current = ++generation
    const url = 'playback?id=' + encodeURIComponent(row.id)
    status.textContent = 'Opening recording…'
    try {
      const response = await fetch(url)
      if (!response.ok) throw Error()
      const tape = await response.json()
      if (current !== generation || !dialog.open) return
      open(tape, url)
      dialog.close()
    } catch {
      if (current === generation)
        status.textContent = 'Could not open this recording. Try a different one.'
    }
  }
  const date = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  function show(agents: boolean) {
    generation++
    type.forEach((b, i) => b.setAttribute('aria-pressed', String(agents === (i === 0))))
    const visible = catalog.filter((r) => r.agents === agents)
    list.replaceChildren(
      ...visible.map((row) => {
        const item = document.createElement('button')
        item.dataset.id = row.id
        const heading = document.createElement('strong')
        const detail = document.createElement('div')
        const time = document.createElement('time')
        const number = row.people + (row.people === 1 ? ' resident' : ' residents')
        heading.textContent = [row.title, row.first, number].filter(Boolean).join(' · ')
        time.dateTime = row.date.replace(' ', 'T') + 'Z'
        time.textContent = date.format(new Date(time.dateTime))
        const usage = row.agents
          ? [row.attempts + ' calls', row.tokens ? row.tokens.toLocaleString() + ' tokens' : '']
          : []
        detail.textContent = [row.seconds + 's window', ...usage].filter(Boolean).join(' · ')
        item.title = row.id
        item.append(heading, time, detail)
        item.onclick = () => void choose(row)
        return item
      }),
    )
    list.scrollTop = 0
    status.textContent = visible.length
      ? ''
      : agents
        ? 'No saved agent sessions.'
        : 'No saved rehearsals.'
  }
  picker.onclick = async () => {
    const current = ++generation
    list.replaceChildren()
    dialog.showModal()
    status.textContent = 'Checking saved days…'
    type.forEach((b) => (b.disabled = true))
    try {
      const response = await fetch('library')
      if (!response.ok) throw Error()
      const index = await response.json()
      if (current !== generation || !dialog.open) return
      catalog = index
      const agents = catalog.filter((r) => r.agents).length
      type[0].textContent = 'Agents · ' + agents
      type[1].textContent = 'Rehearsals · ' + (catalog.length - agents)
      type.forEach((b) => (b.disabled = false))
      show(agents > 0)
    } catch {
      if (current === generation)
        status.textContent = 'Could not list saved days. Open a day.json file instead.'
    }
  }
  type[0].onclick = () => show(true)
  type[1].onclick = () => show(false)
  return dialog
}
