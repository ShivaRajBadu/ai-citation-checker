'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { date, many } from '../lib/site.ts'
import type { Finding, Report, Status } from '../lib/types.ts'
import { count, isWaiting, ORDER, placeOf, STATUS } from '../lib/words.ts'
import { Evidence } from './Evidence.tsx'
import { Strip } from './Strip.tsx'
import { Mark } from './Top.tsx'

const NOTHING: Record<Status, string> = {
  missing: 'Everything the checker looked for was found.', look: 'Nothing here needs a second look.',
  unchecked: 'Everything could be checked.', found: 'Nothing has been confirmed yet.',
}

export function Desk({ first, site }: { first: Report; site: string }) {
  const router = useRouter()
  const [report, setReport] = useState(first)
  const [chosen, setChosen] = useState<Status | null>(null), [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState(false), [problem, setProblem] = useState('')
  const sharing = useRef<HTMLDialogElement>(null), removing = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLParagraphElement>(null)
  const { findings, state, id } = report
  const busy = state === 'reading' || state === 'checking'

  useEffect(() => {
    if (!busy) return
    let over = false, timer: ReturnType<typeof setTimeout>
    const look = async () => {
      const next = await fetch(`/api/reports/${id}`).then(answer => (answer.ok ? answer.json() : null)).catch(() => null)
      if (over) return
      if (next) setReport(next)
      timer = setTimeout(look, 1500)
    }
    timer = setTimeout(look, 800)
    return () => { over = true; clearTimeout(timer) }
  }, [busy, id])

  async function change(body: object): Promise<Report | null> {
    setProblem('')
    try {
      const answer = await fetch(`/api/reports/${id}`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
      const next = await answer.json()
      if (!answer.ok) throw new Error(next.problem)
      return next
    } catch (problem) {
      setProblem((problem as Error).message || 'That wasn’t saved. Try again.')
      return null
    }
  }

  const tab = chosen ?? ORDER.find(status => count(findings, status)) ?? 'missing'
  const items = findings.filter(one => one.status === tab)
  const current = items.find(one => one.id === picked) ?? items.find(isWaiting) ?? items[0]
  const waiting = findings.filter(isWaiting).length, toFix = findings.filter(one => one.decision?.verdict === 'fix').length
  const unsure = findings.filter(one => one.status === 'unchecked' && !one.decision).length

  const go = (status: Status) => { setChosen(status); setPicked(null); setOpen(false) }
  const pick = (one: Finding) => { setPicked(one.id); setOpen(true); requestAnimationFrame(() => heading.current?.focus({ preventScroll: innerWidth > 860 })) }

  async function decide(one: Finding, verdict: 'fine' | 'fix' | null, note: string) {
    const next = await change({ finding: one.id, verdict, note })
    if (!next) return
    setReport(next)
    if (!verdict) return
    const left = next.findings.filter(other => other.status === tab), at = left.findIndex(other => other.id === one.id)
    const after = [...left.slice(at + 1), ...left.slice(0, at)].find(other => !other.decision)
    if (after) pick(after); else setOpen(false)
  }

  async function again() {
    const next = await change({ again: true })
    if (next) setReport(next)
  }
  async function remove() {
    const answer = await fetch(`/api/reports/${id}`, { method: 'DELETE' }).catch(() => null)
    if (answer?.ok) { router.push('/'); router.refresh() } else { removing.current?.close(); setProblem('The report wasn’t deleted. Try again.') }
  }

  return <main className="column">
    <div className="title">
      <div><h1>{report.title}</h1><p className="quiet small">{report.file}{report.pages ? `, ${many(report.pages, 'page')}` : ''}. {report.finished && !busy ? `Checked on ${date(report.finished)}.` : ''}</p></div>
      {!busy && <div className="actions">
        <button className="button" onClick={again}>Check again</button>
        {state === 'done' && <button className="button main" onClick={() => sharing.current?.showModal()}>Share the results</button>}
      </div>}
    </div>
    <p role="alert" className="problem">{problem}</p>

    <section className="panel summary" aria-label="Summary">
      <div>
        <p className="headline" role="status">{
          state === 'failed' ? 'This file couldn’t be checked' : state === 'reading' ? 'Reading the report…' : busy ? 'Checking…'
            : !findings.length ? 'There was nothing to check' : waiting ? `${many(waiting, 'thing')} to look at before this goes out`
              : toFix ? `${many(toFix, 'thing')} still to fix before this goes out` : 'Nothing left to look at'}</p>
        <p className="quiet">{
          state === 'failed' ? report.problem : busy ? (report.progress.all ? `${report.progress.done} of ${report.progress.all} done. You can start on the results below.` : 'This takes a few seconds.')
            : !findings.length ? 'No source list, links, long quotes or totals were found in this report.'
              : unsure ? `${many(unsure, 'other')} couldn’t be checked automatically.` : `${many(findings.length, 'check')} done.`}</p>
        {busy && <progress max={report.progress.all || 1} value={report.progress.done} aria-label="Progress" />}
      </div>
      {report.pages && findings.length > 0 ? <Strip findings={findings} pages={report.pages} /> : null}
    </section>

    {findings.length > 0 && <>
      <div className="tabs" role="group" aria-label="Show">{ORDER.map(status => <button key={status} className="tab" aria-pressed={status === tab} onClick={() => go(status)}>
        <Mark status={status} />{STATUS[status]} <b>{count(findings, status)}</b>
      </button>)}</div>
      <div className={`work${open ? ' open' : ''}`}>
        {items.length ? <ul className="panel queue">{items.map(one => <li key={one.id}><button aria-current={one === current} onClick={() => pick(one)}>
          <span className="row small quiet"><span>{placeOf(one)}</span><span>{one.decision ? (one.decision.verdict === 'fine' ? 'Fine' : 'To fix') : ''}</span></span>
          <span className="words">{one.text}</span>
        </button></li>)}</ul> : <p className="panel empty">{busy ? 'Nothing here so far.' : NOTHING[tab]}</p>}
        {current && <section className="panel detail" aria-label="What was found">
          <button className="plain back" onClick={() => setOpen(false)}>Back to the list</button>
          <p className="quiet small" ref={heading} tabIndex={-1}>{placeOf(current)}</p>
          <blockquote>{current.text}</blockquote>
          <h2>{current.say}</h2>
          <Evidence items={current.evidence} />
          <Decide key={`${current.id} ${current.decision?.at ?? ''}`} finding={current} save={decide} />
        </section>}
      </div>
    </>}

    {!busy && <div className="foot">
      <p className="quiet small">“Not found” doesn’t prove that a source is made up. It means it wasn’t where the report says, and wasn’t in the catalogues either.{report.silent.length ? ` ${report.silent.join(' and ')} didn’t answer during this check, so check again later.` : ''}</p>
      <button className="plain small" onClick={() => removing.current?.showModal()}>Delete this report</button>
    </div>}

    <Share dialog={sharing} report={report} site={site} change={async on => { const next = await change({ share: on }); if (next) setReport(now => ({ ...now, share: next.share ?? undefined })) }} />
    <dialog ref={removing} aria-labelledby="remove-title">
      <h2 id="remove-title">Delete this report?</h2>
      <p>The file, the results, your decisions and the shared link are removed for good.</p>
      <div className="buttons"><button className="button" onClick={() => removing.current?.close()}>Keep it</button><button className="button main" onClick={remove}>Delete</button></div>
    </dialog>
  </main>
}

function Decide({ finding, save }: { finding: Finding; save: (one: Finding, verdict: 'fine' | 'fix' | null, note: string) => Promise<void> }) {
  const [note, setNote] = useState(finding.decision?.note ?? ''), [saving, setSaving] = useState(false)
  const verdict = finding.decision?.verdict
  const send = async (next: 'fine' | 'fix' | null) => { setSaving(true); await save(finding, next, note); setSaving(false) }
  return <div className="decide">
    <label>Note <textarea value={note} maxLength={1000} onChange={event => setNote(event.target.value)} aria-describedby="note-help" /></label>
    <p id="note-help" className="quiet small">People you share the results with can read it.</p>
    <div className="buttons">
      <button className={`button${verdict === 'fine' ? ' on' : ''}`} aria-pressed={verdict === 'fine'} disabled={saving} onClick={() => send('fine')}>It’s fine</button>
      <button className={`button${verdict === 'fix' ? ' on' : ''}`} aria-pressed={verdict === 'fix'} disabled={saving} onClick={() => send('fix')}>Needs fixing</button>
      {verdict && <button className="plain" disabled={saving} onClick={() => send(null)}>Undo</button>}
    </div>
  </div>
}

function Share({ dialog, report, site, change }: { dialog: React.RefObject<HTMLDialogElement | null>; report: Report; site: string; change: (on: boolean) => Promise<void> }) {
  const [copied, setCopied] = useState(false), [origin, setOrigin] = useState(site)
  useEffect(() => { if (!site) setOrigin(location.origin) }, [site])
  const link = report.share ? `${origin}/s/${report.share}` : ''
  const waiting = report.findings.filter(isWaiting).length
  return <dialog ref={dialog} aria-labelledby="share-title" onClose={() => setCopied(false)}>
    <h2 id="share-title">Share the results</h2>
    <p>Anyone with the link can read the results, your decisions and your notes. They can’t open the file or change anything.</p>
    {waiting > 0 && <p>{many(waiting, 'thing')} still {waiting === 1 ? 'hasn’t' : 'haven’t'} been decided. The page will say so.</p>}
    {!site && <p className="quiet small">This copy runs only on your computer, so the link opens only here for now.</p>}
    {link ? <div className="link"><input readOnly value={link} aria-label="Link" onFocus={event => event.target.select()} />
      <button className="button main" onClick={async () => { await navigator.clipboard.writeText(link).then(() => setCopied(true), () => {}) }}>{copied ? 'Copied' : 'Copy'}</button></div> : null}
    <div className="buttons">
      {link ? <><button className="button" onClick={() => change(false)}>Turn the link off</button><a className="button" href={link} target="_blank" rel="noreferrer">Open it</a></>
        : <button className="button main" onClick={() => change(true)}>Create a link</button>}
      <button className="button" onClick={() => dialog.current?.close()}>Close</button>
    </div>
  </dialog>
}
