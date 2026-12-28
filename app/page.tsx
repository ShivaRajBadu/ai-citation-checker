import Link from 'next/link'
import { Cover } from '../components/Cover.tsx'
import { Sample } from '../components/Sample.tsx'
import { Sign } from '../components/Sign.tsx'
import { Top } from '../components/Top.tsx'
import { Upload } from '../components/Upload.tsx'
import { CODE, date, many } from '../lib/site.ts'
import { list } from '../lib/store.ts'
import type { Status } from '../lib/types.ts'

export const dynamic = 'force-dynamic'

const MEANS: [Status, string, string][] = [
  ['missing', 'Not found', 'A source nobody has heard of, or a quote whose words aren’t in it.'],
  ['look', 'Needs a look', 'The wrong year or author, a dead link, a total that doesn’t add up, a mark that ChatGPT left.'],
  ['unchecked', 'Couldn’t check', 'A site that blocks programs, or a law. Look at these yourself.'],
  ['found', 'Confirmed', 'The source exists and matches, with the evidence to prove it.'],
]

export default async function Home() {
  const reports = await list()
  return <><Top><a className="plain" href={CODE}>Code on GitHub</a></Top>
    <main className={reports.length ? 'home' : 'home first'}>
      <div className="intro">
        <h1>Check a report before it goes out</h1>
        <p className="lead">Every source is looked up, every link opened, every quote compared and every total added up. What’s wrong gets a flag on the page where it stands.</p>
        {!reports.length && <Upload />}
      </div>
      {!reports.length ? <Sample /> : <ul className="shelf">
        <li><Upload /></li>
        {reports.map(report => <li key={report.id}><Link href={`/r/${report.id}`}>
          <Cover id={report.id} title={report.title} kind={report.kind} edge={report.edge} />
          <strong>{report.title}</strong>
          <span className={report.open ? 'open' : ''}>{report.state === 'failed' ? 'Couldn’t be read' : report.state !== 'done' ? 'Checking…' : report.open ? `${report.open} to look at` : 'Nothing left to look at'}</span>
          <small>{[report.pages && many(report.pages, 'page'), date(report.at)].filter(Boolean).join(', ')}</small>
        </Link></li>)}
      </ul>}
      <section className="means">
        <h2>What the flags mean</h2>
        <dl>{MEANS.map(([status, name, means]) => <div key={status}><dt><Sign status={status} />{name}</dt><dd>{means}</dd></div>)}</dl>
        <p>The file stays on this computer. Titles from its source list are looked up in public catalogues (PubMed, OpenAlex, Crossref and Open Library), and the links in it are opened. No AI is used.</p>
      </section>
    </main></>
}
