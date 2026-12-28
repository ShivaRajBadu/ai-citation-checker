import Link from 'next/link'
import { Top } from '../components/Top.tsx'
import { Upload } from '../components/Upload.tsx'
import { CODE, date, many } from '../lib/site.ts'
import { list } from '../lib/store.ts'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const reports = await list()
  return <><Top><a className="plain" href={CODE}>Code on GitHub</a></Top>
    <main className="column narrow home">
      <h1>Check a report before it goes out</h1>
      <p className="lead">See which sources can’t be found, which quotes don’t match, which totals don’t add up and where an AI tool left its marks. You get the evidence for each one and decide what to do.</p>
      <Upload />
      <p className="privacy quiet small">The file stays on this computer. To check it, titles from its source list are looked up in public catalogues (PubMed, OpenAlex, Crossref and Open Library), and the links in it are opened. No AI is used.</p>
      {reports.length > 0 && <section className="past">
        <h2>Reports you’ve checked</h2>
        <ul className="panel">{reports.map(report => <li key={report.id}><Link href={`/r/${report.id}`}>
          <span><strong>{report.title}</strong><span className="quiet small">{date(report.at)}{report.pages ? `, ${many(report.pages, 'page')}` : ''}</span></span>
          <span className="small">{report.state === 'failed' ? 'Couldn’t be read' : report.state !== 'done' ? 'Checking…' : report.open ? `${report.open} to look at` : 'Nothing left to look at'}</span>
        </Link></li>)}</ul>
      </section>}
    </main></>
}
