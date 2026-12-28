'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { date, many } from '../lib/site.ts'
import type { Block } from '../lib/read/types.ts'
import type { Finding, Kind, Report, Spot, Status } from '../lib/types.ts'
import { count, isWaiting, KINDS, nameOf, ORDER, placesOf, STATUS } from '../lib/words.ts'
import { PageView } from './PageView.tsx'
import { Proof, Said } from './Proof.tsx'
import { type Pages, Sheets } from './Sheets.tsx'
import { Icon, Sign } from './Sign.tsx'
import { Logo } from './Top.tsx'

const NOTHING: Record<Status, string> = {
  missing: 'Everything the checker looked for was found.', look: 'Nothing here needs a second look.',
  unchecked: 'Everything could be checked.', found: 'Nothing has been confirmed yet.',
}

type Paper = { kind: 'pdf' | 'docx'; pages: Pages; blocks?: (Block & { page: number })[] }
/** What is on the table: one finding, one page, or with neither, the whole report. */
type View = { picked: string | null; page: number | null; focus?: Spot[] }
const ALL: View = { picked: null, page: null }

export function Desk({ first, site }: { first: Report; site: string }) {
  const router = useRouter()
  const [report, setReport] = useState(first), [paper, setPaper] = useState<Paper | null>(null)
  const [chosen, setChosen] = useState<Status | null>(null), [view, setView] = useState<View>(ALL), [large, setLarge] = useState(false)
  const [problem, setProblem] = useState('')
  const sharing = useRef<HTMLDialogElement>(null), removing = useRef<HTMLDialogElement>(null), rows = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null)
  const pushed = useRef(false)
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

  // The pages are there as soon as the file has been read.
  const readable = state === 'checking' || state === 'done'
  useEffect(() => {
    if (paper || !readable) return
    let over = false
    fetch(`/api/reports/${id}/paper`).then(answer => (answer.ok ? answer.json() : null)).then(next => { if (!over && next) setPaper(next) }).catch(() => {})
    return () => { over = true }
  }, [paper, readable, id, report.progress.done])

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
  const items = findings.filter(one => one.status === tab), current = findings.find(one => one.id === view.picked)
  const waiting = findings.filter(isWaiting)
  // A report of one page needs no overview.
  const single = paper?.pages.length === 1, shown = paper && (view.focus?.[0][0] ?? view.page ?? (single ? 1 : null)), word = report.kind === 'docx'

  const viewOf = (one: Finding, focus = placesOf(one)[0]?.at): View => ({ picked: one.id, page: focus?.[0][0] ?? null, focus })
  function pick(one: Finding, focus?: Spot[]) {
    // The browser's back button returns to the whole report.
    if (!view.picked) { history.pushState(null, '', `#${one.id}`); pushed.current = true } else history.replaceState(null, '', `#${one.id}`)
    setChosen(one.status)
    setView(viewOf(one, focus))
    setLarge(false)
    requestAnimationFrame(() => {
      rows.current?.querySelector(`[data-row="${one.id}"]`)?.scrollIntoView({ block: 'nearest' })
      if (innerWidth <= 860) scrollTo({ top: 0 }); else heading.current?.closest('.panel')?.scrollTo({ top: 0 })
      heading.current?.focus({ preventScroll: true })
    })
  }
  function close() {
    if (pushed.current) return history.back()
    history.replaceState(null, '', location.pathname)
    setView(ALL)
  }
  const latest = useRef({ findings, viewOf })
  useEffect(() => { latest.current = { findings, viewOf } })
  useEffect(() => {
    const follow = () => {
      const one = latest.current.findings.find(one => one.id === location.hash.slice(1))
      pushed.current = false
      setView(one ? latest.current.viewOf(one) : ALL)
      if (one) setChosen(one.status)
    }
    if (location.hash) follow()
    addEventListener('popstate', follow)
    return () => removeEventListener('popstate', follow)
  }, [])

  function openPage(page: number) {
    const on = findings.flatMap(one => placesOf(one).filter(({ at }) => at.some(spot => spot[0] === page)).map(({ at }) => ({ one, at })))
    const best = on.find(({ one }) => one.status === tab && isWaiting(one)) ?? ORDER.flatMap(status => on.filter(({ one }) => one.status === status))[0]
    if (best && best.one.status !== 'found') pick(best.one, best.at)
    else setView({ picked: null, page })
  }
  const step = (by: number) => {
    const at = items.findIndex(one => one.id === view.picked), next = items[at < 0 ? 0 : at + by]
    if (next) pick(next)
  }

  async function decide(one: Finding, verdict: 'fine' | 'fix' | null, note: string) {
    const next = await change({ finding: one.id, verdict, note })
    if (!next) return
    setReport(next)
    if (!verdict) return
    const own = next.findings.filter(other => other.status === one.status), at = own.findIndex(other => other.id === one.id)
    const after = [...own.slice(at + 1), ...own.slice(0, at)].find(other => !other.decision) ?? next.findings.find(isWaiting)
    if (after) pick(after); else close()
  }
  async function again() {
    const next = await change({ again: true })
    if (next) { setView(ALL); history.replaceState(null, '', location.pathname); setReport(next) }
  }
  async function remove() {
    const answer = await fetch(`/api/reports/${id}`, { method: 'DELETE' }).catch(() => null)
    if (answer?.ok) { router.push('/'); router.refresh() } else { removing.current?.close(); setProblem('The report wasn’t deleted. Try again.') }
  }

  // The page that probably comes next is drawn already while this one is being read.
  const following = current && items[items.indexOf(current) + 1], coming = (following && placesOf(following)[0]?.at[0][0]) ?? (shown ? shown + 1 : 0)
  useEffect(() => {
    if (word || !shown || !coming || coming === shown || coming > (paper?.pages.length ?? 0)) return
    const timer = setTimeout(() => void fetch(`/api/reports/${id}/pages/${coming}`, { priority: 'low' }).catch(() => {}), 600)
    return () => clearTimeout(timer)
  }, [id, word, shown, coming, paper])

  // 1 and 2 decide, J and K go on and back, Escape shows the whole report.
  const keys = useRef<(key: string) => boolean>(() => false)
  useEffect(() => {
    keys.current = key => {
      if (key === 'j') step(1); else if (key === 'k') step(-1)
      else if (key === 'Escape' && (view.picked || view.page)) { if (view.picked) close(); else setView(ALL) }
      else if (current && (key === '1' || key === '2')) void decide(current, key === '1' ? 'fine' : 'fix', current.decision?.note ?? '')
      else return false
      return true
    }
  })
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea, dialog')) return
      if (keys.current(event.key)) event.preventDefault()
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])

  const about = [report.file, report.pages && many(report.pages, 'page'), report.finished && !busy && `checked on ${date(report.finished)}`].filter(Boolean).join(', ')
  return <div className={`work ${state === 'failed' ? 'failed' : current ? 'one' : shown ? 'page' : 'all'}`}>
    <header className="top bar">
      <a className="brand" href="/" aria-label="All reports" title="All reports"><Logo /></a>
      <div className="name"><h1>{report.title}</h1><p>{about}</p></div>
      {!busy && <div className="actions">
        <button className="button" onClick={again}>Check again</button>
        {state === 'done' && findings.length > 0 && <button className="button main" onClick={() => sharing.current?.showModal()}>Share the results</button>}
      </div>}
    </header>
    <p role="alert" className="problem">{problem}</p>

    <aside className="queue" aria-label="Results">
      <div className="kinds" role="group" aria-label="Show">{ORDER.map(status => <button key={status} aria-pressed={status === tab} onClick={() => setChosen(status)}>
        <Sign status={status} /><span>{STATUS[status]}</span><b>{count(findings, status)}</b>
      </button>)}</div>
      <div className="rows" ref={rows}>{items.length ? <ol>{items.map(one => <li key={one.id}><button data-row={one.id} className={one.decision ? 'done' : ''} aria-current={one === current || undefined} onClick={() => pick(one)}>
        <span className="line"><b>{nameOf(one)}</b>{one.decision ? <span className={`mine ${one.decision.verdict}`}><Icon name={one.decision.verdict === 'fine' ? 'tick' : 'pencil'} />{one.decision.verdict === 'fine' ? 'Fine' : 'To fix'}</span> : one.page && <span>p. {one.page}</span>}</span>
        <span className={one.ours ? 'words ours' : 'words'}>{one.text}</span>
      </button></li>)}</ol> : <p className="empty">{busy ? 'Nothing here so far.' : findings.length ? NOTHING[tab] : 'Nothing here.'}</p>}</div>
    </aside>

    <main className="desk" aria-label="The report">
      <div className="tools">
        {single ? <span /> : (shown || current) && <button className="tool" onClick={() => (view.picked ? close() : setView(ALL))}><Icon name="pages" />{word ? 'Whole report' : 'All pages'}</button>}
        {shown && paper ? <>
          <div className="pager" hidden={single}>
            <button className="tool" aria-label="Page before" disabled={shown <= 1} onClick={() => setView({ ...view, page: shown - 1, focus: undefined })}><Icon name="back" /></button>
            <span>{word ? 'Part' : 'Page'} <b>{shown}</b> of {paper.pages.length}</span>
            <button className="tool" aria-label="Page after" disabled={shown >= paper.pages.length} onClick={() => setView({ ...view, page: shown + 1, focus: undefined })}><Icon name="next" /></button>
          </div>
          {word ? <span /> : <button className="tool" aria-pressed={large} onClick={() => setLarge(!large)}><Icon name={large ? 'smaller' : 'larger'} />{large ? 'Whole page' : 'Larger'}</button>}
        </> : paper && !current && <p>{word ? 'The whole report. Choose a part to see what was found in it.' : `${many(paper.pages.length, 'page')}. Choose one to see what was found on it.`}</p>}
      </div>
      {!paper ? <div className="view waiting"><div className="sheet blank" /></div>
        : shown ? <PageView id={id} pages={paper.pages} blocks={paper.blocks} number={shown} findings={findings} current={current} focus={view.focus} large={large} pick={pick} zoom={() => setLarge(!large)} />
          : <div className="view"><Sheets id={id} pages={paper.pages} findings={findings} word={word} open={openPage} /></div>}
    </main>

    <aside className="panel" aria-label={current ? 'What was found' : 'Summary'}>
      {current ? <>
        <div className={`verdict ${current.status}`}>
          <div className="line">
            <button className="tool back" onClick={close}><Icon name="back" />Whole report</button>
            <p className="state"><Sign status={current.status} />{STATUS[current.status]}</p>
            <div className="pager">
              <button className="tool" aria-label="Result before" title="Result before (K)" disabled={items[0] === current} onClick={() => step(-1)}><Icon name="back" /></button>
              <button className="tool" aria-label="Next result" title="Next result (J)" disabled={items.at(-1) === current} onClick={() => step(1)}><Icon name="next" /></button>
            </div>
          </div>
          <h2 ref={heading} tabIndex={-1}>{current.say}</h2>
        </div>
        <div className="body">
          <section>
            <h3>{nameOf(current)}{!current.page && current.under ? `, under “${current.under}”` : ''}</h3>
            <Said one={current} />
            {current.also && <p className="also">{placesOf(current).filter(place => !current.evidence.some(item => item.at === place.at)).map((place, at) =>
              <button key={at} aria-pressed={place.at === view.focus} onClick={() => setView({ picked: current.id, page: place.at[0][0], focus: place.at })}>{place.tag}{!word && <span>p. {place.at[0][0]}</span>}</button>)}</p>}
          </section>
          <Proof one={current} show={focus => setView({ picked: current.id, page: focus[0][0], focus })} />
        </div>
        <Decide key={`${current.id} ${current.decision?.at ?? ''}`} finding={current} save={decide} />
      </> : <Summary report={report} busy={busy} waiting={waiting.length} begin={() => waiting[0] && pick(waiting.find(one => one.status === tab) ?? waiting[0])} remove={() => removing.current?.showModal()} />}
    </aside>

    <Share dialog={sharing} report={report} site={site} change={async on => { const next = await change({ share: on }); if (next) setReport(now => ({ ...now, share: next.share ?? undefined })) }} />
    <dialog ref={removing} aria-labelledby="remove-title">
      <h2 id="remove-title">Delete this report?</h2>
      <p>The file, the results, your decisions and the shared link are removed for good.</p>
      <div className="buttons"><button className="button" onClick={() => removing.current?.close()}>Keep it</button><button className="button main" onClick={remove}>Delete</button></div>
    </dialog>
  </div>
}

function Summary({ report, busy, waiting, begin, remove }: { report: Report; busy: boolean; waiting: number; begin: () => void; remove: () => void }) {
  const { findings, state, progress, silent } = report, toFix = findings.filter(one => one.decision?.verdict === 'fix').length
  const done = findings.filter(one => (one.status === 'missing' || one.status === 'look') && one.decision).length
  const kinds = (Object.keys(KINDS) as Kind[]).filter(kind => findings.some(one => one.kind === kind))
  return <div className="summary">
    <h2 role="status">{
      state === 'failed' ? 'This file couldn’t be checked' : state === 'reading' ? 'Reading the report…' : busy ? 'Checking every source, link, quote and total…'
        : !findings.length ? 'There was nothing to check' : waiting ? `${many(waiting, 'thing')} to look at before this goes out`
          : toFix ? `${many(toFix, 'thing')} still to fix before this goes out` : 'Nothing left to look at'}</h2>
    {state === 'failed' ? <p>{report.problem}</p> : busy ? <>
      <p>{progress.all ? `${progress.done} of ${progress.all} done.${findings.length ? ' You can start on the first results.' : ''}` : 'This takes a few seconds.'}</p>
      <progress max={progress.all || 1} value={progress.done} aria-label="Progress" />
    </> : !findings.length ? <p>No source list, links, long quotes or totals were found in this report.</p>
      : done > 0 && waiting > 0 ? <p>You’ve decided {done} of {done + waiting} so far.</p> : null}
    {waiting > 0 && <button className="button main" onClick={begin}>{done ? 'Go on' : 'Start with the first one'}</button>}
    {kinds.length > 0 && <table className="tally">
      <thead><tr><td />{ORDER.map(status => <th key={status} scope="col"><Sign status={status} /><span className="unseen">{STATUS[status]}</span></th>)}</tr></thead>
      <tbody>{kinds.map(kind => { const own = findings.filter(one => one.kind === kind); return <tr key={kind}><th scope="row">{KINDS[kind]}</th>{ORDER.map(status => { const number = count(own, status); return <td key={status} className={number ? '' : 'none'}>{number}</td> })}</tr> })}</tbody>
    </table>}
    {!busy && findings.length > 0 && <p className="fine">“Not found” doesn’t prove that a source is made up. It means it wasn’t where the report says, and wasn’t in the catalogues either.{silent.length ? ` ${silent.join(' and ')} didn’t answer during this check, so check again later.` : ''}</p>}
    {state === 'failed' && <a className="button main" href="/">Choose another file</a>}
    {!busy && <button className="plain" onClick={remove}>Delete this report</button>}
  </div>
}

function Decide({ finding, save }: { finding: Finding; save: (one: Finding, verdict: 'fine' | 'fix' | null, note: string) => Promise<void> }) {
  const [note, setNote] = useState(finding.decision?.note ?? ''), [saving, setSaving] = useState(false), [open, setOpen] = useState(!!finding.decision?.note)
  const verdict = finding.decision?.verdict
  const send = async (next: 'fine' | 'fix' | null) => { setSaving(true); await save(finding, next, note); setSaving(false) }
  return <div className="decide">
    {open ? <label>Your note<textarea value={note} maxLength={1000} autoFocus={!finding.decision} onChange={event => setNote(event.target.value)} aria-describedby="note-help" /><small id="note-help">People you share the results with can read it. It’s saved with your decision.</small></label>
      : <button className="plain" onClick={() => setOpen(true)}>Add a note</button>}
    <div className="choice">
      <button className="button" aria-pressed={verdict === 'fine'} disabled={saving} onClick={() => send('fine')}><Icon name="tick" />It’s fine<kbd>1</kbd></button>
      <button className="button" aria-pressed={verdict === 'fix'} disabled={saving} onClick={() => send('fix')}><Icon name="pencil" />Needs fixing<kbd>2</kbd></button>
    </div>
    {verdict && <p className="decided">You marked this as {verdict === 'fine' ? 'fine' : 'something to fix'}. <button className="plain" disabled={saving} onClick={() => send(null)}>Undo</button></p>}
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
    {!site && <p className="fine">This copy runs only on your computer, so the link opens only here for now.</p>}
    {link ? <div className="link"><input readOnly value={link} aria-label="Link" onFocus={event => event.target.select()} />
      <button className="button main" onClick={async () => { await navigator.clipboard.writeText(link).then(() => setCopied(true), () => {}) }}>{copied ? 'Copied' : 'Copy'}</button></div> : null}
    <div className="buttons">
      {link ? <><button className="button" onClick={() => change(false)}>Turn the link off</button><a className="button" href={link} target="_blank" rel="noreferrer">Open it</a></>
        : <button className="button main" onClick={() => change(true)}>Create a link</button>}
      <button className="button" onClick={() => dialog.current?.close()}>Close</button>
    </div>
  </dialog>
}
