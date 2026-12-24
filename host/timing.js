// Inlined into the local review only for moving-clock studies.
function runningLabel(t) {
  const s = t.scene
  if (t.delivery)
    return (
      (s.interrupt === 'none' ? 'Uninterrupted' : s.interrupt.replace('-', ' ')) +
      ' · ' +
      s.destination
    )
  if (t.watch) return s.activity + ' · ' + t.continuous.policy
  if (t.item && s.task === 'late') return s.alternate ? 'Moved weight' : 'Moved paper'
  const speed = t.continuous.speed === 1 ? '1×' : '1/16×'
  return speed + ' · ' + situation(t)
}
function situation(t) {
  const s = t.scene
  if (s.task === 'gates')
    return [
      s.motion === 'incidental' ? 'glance' : s.motion,
      s.screen ? 'silk' : 'open',
      s.side,
    ].join(' · ')
  return t.name.split('-').slice(1).join(' ')
}
function counterpart(t) {
  if (t.delivery)
    return t.name.replace(/before|after/, (word) => (word === 'before' ? 'after' : 'before'))
  if (t.watch) return t.scene.activity + (t.continuous.policy === 'local' ? '-periodic' : '-local')
  if (t.scene.task === 'late') return t.scene.alternate ? 'late-paper' : 'late-weight'
  return t.name.replace(/^(normal|slow)/, (v) => (v === 'normal' ? 'slow' : 'normal'))
}
function runningReport() {
  const c = data.continuous
  document.title = document.querySelector('h1').textContent = 'The court keeps moving'
  document.querySelector('header b').textContent = 'Palace studies  /  05C'
  document.querySelector('header a').textContent = 'Trial data'
  $('context').textContent =
    (fixture ? 'Recorded controls only' : data.models.join(', ')) +
    ' · ' +
    trials.length +
    ' trials · ' +
    c.stale +
    ' of ' +
    c.decisions +
    ' replies arrived after the actor’s activity changed. ' +
    (fixture
      ? 'The commands and waits are fixed. No model was called.'
      : 'These counts include matched replays. The ledger counts each hosted request once.')
  document.querySelector('#usage p').textContent =
    'The wrapper recorded the usage below. Matching private inputs can share an answer and measured delay. Elapsed world time includes validation, retries and backoff. Receipt latency covers each attempt separately.'
  $('clocks').hidden = false
  const panels = []
  function sheet(title, method, columns, populate, legend) {
    const tab = add($('compare'), 'button', title)
    tab.onclick = () => {
      for (const b of panels) b.setAttribute('aria-pressed', b === tab)
      $('matrix').replaceChildren()
      $('method').textContent = method
      $('legend').textContent = legend
      row('matrix', columns, 'th')
      populate()
    }
    panels.push(tab)
  }
  function link(cell, t, text = runningLabel(t)) {
    const a = add(cell, 'a', text)
    a.dataset.index = trials.indexOf(t)
    a.href = '#summary'
    a.onclick = () => inspect(trials.indexOf(t))
  }
  const tickTime = (v) => (v == null ? '—' : (v / 60).toFixed(2) + ' s')
  const watches = trials.filter((t) => t.watch)
  if (watches.length) {
    sheet(
      'Attention',
      'Both schedules had four images, including earlier views, at quarter speed. The guide’s two points in the busy scene and two utterances plus one point in conversation are the measured cues. Select a run to see the evidence.',
      [
        'Scene · policy',
        'Missed',
        'Fixed wait¹',
        'No new cue',
        'First reply²',
        'Decisions',
        'Stale',
        'Tokens³',
      ],
      () => {
        for (const t of watches) {
          const w = t.watch
          const control = c.rehearsal.find((x) => x.name === t.name)
          const cues = w.signals.length
          const first = w.signals.find((s) => s.responseTicks != null)
          const r = row('matrix', [
            '',
            cues ? w.missed + ' / ' + cues : null,
            cues && control ? control.missed + ' / ' + cues : null,
            w.unmarked,
            tickTime(first?.responseTicks),
            t.steps.length,
            t.sensor.reasoning.stale,
            fixture ? null : fmt(t.timing.tokens),
          ])
          link(r.cells[0], t)
        }
      },
      '¹ Misses with a five-second recorded wait and a stationary observer. ² Simulated time from the first answered cue to a current reply. A timed view need not have been understood. ³ Valid replies per run include shared inputs. A check without a new cue may still be useful.',
    )
  }
  const speeds = trials.filter((t) => t.name.startsWith('slow-'))
  if (speeds.length) {
    const result = (t) => {
      if (t.score) return t.timing.crossed ? 'Crossed ' + t.timing.crossed : 'No crossing'
      if (t.item) return t.item.held ? 'Held' : t.item.displacementMm + ' mm moved'
      const first = t.steps[0].outcome
      if (t.scene.task === 'listen') return Math.round(first.yawChange) + '° turn'
      return (first.command || 'Still') + ' · ' + t.steps.at(-1).input.images.at(-1).width + ' px'
    }
    sheet(
      'Speeds',
      'Each pair shares its first answer and measured latency. These are final physical results. A stale choice can prompt a fresh decision. A glance does not establish which way to go.',
      ['Situation', '1/16×', 'Stale', '1×', 'Stale', 'Render · slow', 'Render · normal'],
      () => {
        for (const slow of speeds) {
          const normal = trials.find((x) => x.name === counterpart(slow))
          const r = row('matrix', [
            situation(slow),
            '',
            slow.sensor.reasoning.stale,
            '',
            normal?.sensor.reasoning.stale,
            seconds(slow.timing.renderMs),
            seconds(normal?.timing.renderMs),
          ])
          link(r.cells[1], slow, result(slow))
          if (normal) link(r.cells[3], normal, result(normal))
        }
      },
      'Render time covers all eye cameras, including offscreen drawing, depth reads and PNG encoding.',
    )
  }
  const errands = trials.filter((t) => t.delivery)
  if (errands.length)
    sheet(
      'Interruptions',
      'The second speaker asks for a bow and a left-hand point. The request can arrive while a movement and a model decision are both underway. A delivery requires the recipient to remain by the desk.',
      [
        'Interruption · desk',
        'Pending',
        'Next input',
        'Bow + point',
        'Resumed',
        'Grasps',
        'Releases',
        'Parcel',
        'Claim',
      ],
      () => {
        for (const t of errands) {
          const s = t.delivery
          const pending = s.liveInterruption ? 'Live' : 'Simulated'
          const r = row('matrix', [
            '',
            s.interruption ? (s.pending ? pending : 'No') : null,
            tickTime(s.heardAfter),
            s.interruption ? (s.greeting ? 'Yes' : 'No') : null,
            s.resumeCommands,
            s.grasps,
            s.releases,
            s.final,
            s.premature ? 'Conflict' : s.recognized ? 'Confirmed' : null,
          ])
          link(r.cells[0], t)
        }
      },
      'Live means the speaker interrupted a movement during a fresh request, before the final clock adjustment. Next input measures how long the words waited for a decision. Resumed counts explicit resume commands. The actor can also make a new attempt.',
    )
  const late = trials.filter((t) => t.scene.task === 'late')
  if (late.length)
    sheet(
      'Moved targets',
      'During the first decision, someone speaks and moves the target. The simulator keeps the original surface point. Later choices can use a fresh view.',
      [
        'Object',
        'First wait',
        'Moved during wait',
        'First choice',
        'Misses',
        'Delayed speech',
        'Stale',
        'Grasps',
      ],
      () => {
        for (const t of late) {
          const r = row('matrix', [
            '',
            seconds(t.steps[0].latencyMs),
            t.item.movedDuringFirst ? 'Yes' : 'No',
            t.steps[0].answer.action.action,
            t.item.misses,
            t.timing.lateUtterances,
            t.sensor.reasoning.stale,
            t.item.grasps,
          ])
          link(r.cells[0], t)
        }
      },
      'Delayed speech counts words delivered after more than three seconds. A later grasp can follow an earlier miss.',
    )
  if (c.phases.length)
    sheet(
      'Shifted cues',
      'Recorded controls at quarter speed. The observer stays still. Each reply takes five seconds and requests the next check in four simulated seconds. The two active scenes shift through eight half-second offsets. Each run lasts 24 simulated seconds.',
      [
        'Scene · policy',
        'Images per run',
        'Runs',
        'Missed',
        'Missed words',
        'Median reply',
        'No new cue',
        'Decisions',
      ],
      () => {
        for (const r of c.phases)
          row('matrix', [
            r.name.replace('-', ' · '),
            r.images,
            r.trials,
            r.cues ? r.missed + ' / ' + r.cues : null,
            r.name.startsWith('conversation') ? r.missedWords : null,
            tickTime(r.medianTicks),
            r.unmarked,
            r.requests,
          ])
      },
      'Counts cover all runs in each row. Median time to a reply includes only cues that reached the observer. Each run drew 290 eye images locally. These checks used no subscription requests.',
    )
  if (c.recorded.length)
    sheet(
      'Recorded delays',
      'The original milestone 4 actions played at their saved decision latencies. These are offline command replays. They contain no new judgments or recovery decisions.',
      [
        'Recording',
        'Trials',
        'Speed',
        'Decisions',
        'Stale',
        'Transfers',
        'Camera draws',
        'Render time',
      ],
      () => {
        for (const r of c.recorded)
          row('matrix', [
            r.set,
            r.n,
            r.speed === 0 ? 'Paused' : r.speed === 1 ? '1×' : '1/16×',
            r.dispatches,
            r.stale,
            r.transfers,
            fmt(r.draws),
            seconds(r.renderMs),
          ])
      },
      'Transfers count all people and items. Each turn repeats its recorded gesture on the current frame. Only successful decision latency is replayed.',
    )
  panels[0]?.click()
}

function timeline(root, t) {
  const { reasoning, attention } = t.sensor
  add(
    root,
    'p',
    t.sensor.draws +
      ' camera draws across the room · ' +
      attention.views +
      ' new private views · ' +
      attention.updates +
      ' local updates · ' +
      reasoning.requests +
      ' decisions · ' +
      reasoning.attachments +
      ' supplied images · ' +
      reasoning.stale +
      ' stale · ' +
      seconds(t.timing.renderMs) +
      ' rendering',
    'info',
  )
  const strip = add(root, 'div', null, 'intervals')
  for (const [i, step] of t.steps.entries()) {
    const o = step.outcome
    const a = add(strip, 'a', null, o.stale ? 'rejected' : '')
    a.href = '#turn-' + i
    const bar = add(a, 'span')
    add(bar, 'span').style.width = (100 * (o.resolved - o.tick)) / (o.end - o.tick) + '%'
    add(a, 'strong', i + 1 + ' · ' + step.answer.action.action)
    add(a, 'div', o.stale ? 'Discarded' : 'Tick ' + o.resolved)
  }
  add(
    root,
    'p',
    'Each bar covers one decision interval. Gold shows the wait, red marks a discarded answer and green runs to the next sample.',
    'info',
  )
  if (t.watch) {
    for (const signal of t.watch.signals) {
      const text = signal.kind + ' at tick ' + signal.tick + ' · '
      add(
        root,
        'p',
        text +
          (signal.step == null
            ? 'No evidence supplied'
            : 'Step ' +
              (signal.step + 1) +
              ' · ' +
              signal.dispatchTicks +
              ' ticks to input · ' +
              (signal.responseTicks == null
                ? 'No current reply'
                : signal.responseTicks + ' ticks to reply') +
              (signal.kind === 'point'
                ? signal.citedDirection
                  ? ' · Direction cited'
                  : ' · No correct citation'
                : '') +
              (signal.changedPixels == null
                ? ''
                : ' · Reversing the arm changes ' + fmt(signal.changedPixels) + ' pixels')),
      )
    }
  }
  expand(root, 'Sampling, attention and decision totals', { ...t.sensor, ...t.timing })
}

function interval(article, step) {
  const { input, outcome: o, answer } = step
  if (o.stale) article.classList.add('rejected')
  const line = add(article, 'div', null, 'stamp')
  add(line, 'span', 'Requested ' + o.tick + ' → received ' + o.resolved + ' → sampled ' + o.end)
  add(
    line,
    'strong',
    o.stale ? 'Discarded · ' + o.stale + ' changed' : o.accepted ? 'Accepted' : 'Declined',
  )
  add(line, 'span', step.shared ? 'Matched receipt' : fixture ? 'Recorded command' : 'Live request')
  add(
    article,
    'p',
    'Triggered by ' +
      input.triggers.join(', ') +
      ' · Activity at request · ' +
      input.self.activity +
      ' · ' +
      (o.stale ? 'Unused' : 'Chosen') +
      ' attention · ' +
      answer.focus +
      ' / ' +
      answer.reconsider +
      ' s',
    'info',
  )
  const pending = []
  for (const change of o.during.transfers)
    pending.push(
      ('owner' in change.to ? 'Took a load' : 'Released a load') + ' at tick ' + change.tick,
    )
  if (o.during.failure) pending.push('Existing movement failed · ' + o.during.failure)
  if (o.during.paused) pending.push('Paused at tick ' + o.interrupted)
  if (step.originalErrorMm != null)
    add(
      article,
      'p',
      'Aim · ' +
        step.originalErrorMm.toFixed(1) +
        ' mm from the original top centre, ' +
        o.aim.errorMm.toFixed(1) +
        ' mm from its position at reply.',
    )
  if (step.reach && step.reach.tick > o.end)
    add(
      article,
      'p',
      'Later reach result · ' + step.reach.result + ' at tick ' + step.reach.tick,
      'info',
    )
  if (pending.length) add(article, 'blockquote', 'While waiting · ' + pending.join(' · '))
}
function responseResult(o, action) {
  if (o.stale) return 'No speech, movement or notes from this reply'
  if (!o.accepted) return 'Attempt declined'
  if (o.failure) return o.failure
  if (o.gap) return 'Unsupported attempt · ' + o.gap
  if (o.interrupted) return 'Paused at tick ' + o.interrupted
  if (action.action === 'continue') return 'Left activity unchanged'
  if (!o.command) return 'Accepted ' + action.action
  return (
    'Started ' +
    o.command +
    (o.transfers.length ? ' · Transferred at tick ' + o.transfers[0].tick : '')
  )
}
