import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Proof, Said } from '../../../components/Proof.tsx'
import { Icon, Sign } from '../../../components/Sign.tsx'
import { Top } from '../../../components/Top.tsx'
import { CODE, date, many, NAME } from '../../../lib/site.ts'
import { byToken } from '../../../lib/store.ts'
import type { Finding } from '../../../lib/types.ts'
import { count, isWaiting, ORDER, placeOf, STATUS } from '../../../lib/words.ts'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Results of a check' }

/** What a client sees: every problem, what was decided about it, and what was confirmed. Nothing here can be changed. */
export default async function Shared({ params }: { params: Promise<{ token: string }> }) {
  const report = await byToken((await params).token)
  if (!report) notFound()
  const { findings } = report, all = findings.length
  const fix = findings.filter(one => one.decision?.verdict === 'fix'), fine = findings.filter(one => one.decision?.verdict === 'fine' && one.status !== 'found')
  const waiting = findings.filter(isWaiting), unsure = findings.filter(one => one.status === 'unchecked' && !one.decision)
  const sure = findings.filter(one => one.status === 'found' && one.decision?.verdict !== 'fix')
  const left = [fix.length && `${many(fix.length, 'thing')} still to fix`, waiting.length && `${many(waiting.length, 'thing')} nobody has looked at yet`].filter(Boolean).join(' and ')
  return <><Top home={false} />
    <main className="shared">
      <h1>{report.title}</h1>
      <p className="lead">{left ? `${left}.` : 'Every problem that was found has been looked at.'}</p>
      <p className="fine">Checked on {date(report.finished ?? report.at)}. {many(all, 'source, link, quote or total', 'sources, links, quotes and totals')} looked at.</p>
      <div className="share-of" aria-hidden="true">{ORDER.map(status => count(findings, status) > 0 && <i key={status} className={status} style={{ flexGrow: count(findings, status) }} />)}</div>
      <dl className="counts">{ORDER.map(status => <div key={status}><dt><Sign status={status} />{STATUS[status]}</dt><dd>{count(findings, status)}</dd></div>)}</dl>
      <Group title="Still to be fixed" items={fix} say="Someone looked at these and found that they need a correction." />
      <Group title="Not decided yet" items={waiting} say="The checker found a problem here, and nobody has looked at it yet." />
      <Group title="Looked at and fine" items={fine} say="The checker wasn’t sure about these. Someone looked at them and found nothing wrong." />
      <Group title="Couldn’t be checked automatically" items={unsure} say="Most of these are on sites that block automatic visits, or are laws and unpublished documents." folded />
      <Group title="Confirmed" items={sure} say="The source was found, the words match or the figures add up." folded />
      <footer>
        <p>“Not found” doesn’t prove that a source is made up. It means it wasn’t where the report says, and wasn’t in the catalogues either.</p>
        <p>{NAME} finds sources that don’t exist, quotes that don’t match and totals that don’t add up, before a report goes out. It’s free: <a href={CODE}>get it on GitHub</a>.</p>
      </footer>
    </main></>
}

function Group({ title, say, items, folded }: { title: string; say: string; items: Finding[]; folded?: boolean }) {
  if (!items.length) return null
  const list = <><p className="say">{say}</p><ul>{items.map(one => <li key={one.id} className="slip">
    <div className="line"><p className="state"><Sign status={one.status} />{placeOf(one)}</p>{one.decision && <span className={`mine ${one.decision.verdict}`}><Icon name={one.decision.verdict === 'fine' ? 'tick' : 'pencil'} />{one.decision.verdict === 'fine' ? 'Fine' : 'To fix'}</span>}</div>
    <Said one={one} />
    <h3 className="result">{one.say}</h3>
    {one.decision?.note && <p className="note"><b>Note</b> {one.decision.note}</p>}
    {!folded && <Proof one={one} />}
  </li>)}</ul></>
  return <section>{folded ? <details><summary><h2>{title} <span>{items.length}</span></h2></summary>{list}</details> : <><h2>{title} <span>{items.length}</span></h2>{list}</>}</section>
}
