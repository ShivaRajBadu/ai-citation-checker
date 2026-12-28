import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Evidence } from '../../../components/Evidence.tsx'
import { Mark, Top } from '../../../components/Top.tsx'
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
  return <><Top home={false} />
    <main className="column narrow shared">
      <h1>{report.title}</h1>
      <p className="quiet">Checked on {date(report.finished ?? report.at)}. {many(all, 'source, link, quote or total', 'sources, links, quotes and totals')} looked at.</p>
      <dl className="panel counts">{ORDER.map(status => <div key={status}><dt><span className="state"><Mark status={status} />{STATUS[status]}</span></dt><dd>{count(findings, status)}</dd></div>)}</dl>
      <Group title="Still to be fixed" items={fix} say="Someone looked at these and found that they need a correction." />
      <Group title="Not decided yet" items={waiting} say="The checker found a problem here, and nobody has looked at it yet." />
      <Group title="Looked at and fine" items={fine} say="The checker wasn’t sure about these. Someone looked at them and found nothing wrong." />
      <Group title="Couldn’t be checked automatically" items={unsure} say="Most of these are on sites that block automatic visits, or are laws and unpublished documents." folded />
      <Group title="Confirmed" items={sure} say="The source was found, the words match or the figures add up." folded />
      <footer className="quiet small">
        <p>“Not found” doesn’t prove that a source is made up. It means it wasn’t where the report says, and wasn’t in the catalogues either.</p>
        <p>{NAME} finds sources that don’t exist, quotes that don’t match and totals that don’t add up, before a report goes out. It’s free: <a href={CODE}>get it on GitHub</a>.</p>
      </footer>
    </main></>
}

function Group({ title, say, items, folded }: { title: string; say: string; items: Finding[]; folded?: boolean }) {
  if (!items.length) return null
  const list = <><p className="quiet">{say}</p><ul className="panel items">{items.map(one => <li key={one.id}>
    <p className="quiet small">{placeOf(one)}</p>
    <p className="said">{one.text}</p>
    <p className="result">{one.say}</p>
    {one.decision?.note && <p className="note"><strong>Note:</strong> {one.decision.note}</p>}
    {!folded && <Evidence items={one.evidence} />}
  </li>)}</ul></>
  return <section>{folded ? <details><summary>{title} ({items.length})</summary>{list}</details> : <><h2>{title} ({items.length})</h2>{list}</>}</section>
}
