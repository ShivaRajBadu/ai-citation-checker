import { compareWords, type Piece } from '../lib/compare.ts'
import { yearsIn } from '../lib/text.ts'
import type { Evidence, Finding, Spot } from '../lib/types.ts'
import { isSearch, isWeb, linkName } from '../lib/words.ts'
import { Icon, Sign } from './Sign.tsx'

/** The passage a quote was compared with. */
const passageOf = (one: Finding) => (one.kind === 'quote' ? one.evidence.find(item => item.quote && /^(From the source|The closest passage)/.test(item.say)) : undefined)

/** The words of the report, always in the type of a printed page. Words that the source doesn't have are marked. */
export function Said({ one }: { one: Finding }) {
  if (one.ours) return <p>{one.text}</p>
  const passage = one.status === 'missing' ? passageOf(one) : undefined
  return <blockquote className={`said ${one.status}`}><p>{passage ? <Words pieces={compareWords(one.text, passage.quote!).one} /> : one.text}</p></blockquote>
}

const Words = ({ pieces }: { pieces: Piece[] }) => pieces.map((piece, at) => <span key={at}>{at ? ' ' : ''}{piece.same ? piece.text : <mark>{piece.text}</mark>}</span>)

/** What the checker found, set beside the report wherever the two can be compared. */
export function Proof({ one, show }: { one: Finding; show?: (at: Spot[]) => void }) {
  const passage = passageOf(one), { evidence, asked } = one
  const plain = evidence.filter(item => item !== passage && !item.work && !item.sum && !item.at && !isSearch(item.url))
  const named = evidence.filter(item => item.quote && item !== passage && one.kind !== 'trace'), search = evidence.find(item => isSearch(item.url))
  const trail = plain.filter(item => !named.includes(item))
  const looked = asked?.length && one.status !== 'found' ? `${new Intl.ListFormat('en-GB').format(asked)} ${one.status === 'missing' ? `${asked.length === 1 ? 'doesn’t' : 'don’t'} have this title.` : `${asked.length === 1 ? 'was' : 'were'} searched for the title.`}` : ''
  return <div className="proof">
    {evidence.map((item, at) => item.work ? <Work key={at} item={item} said={one.text} /> : item.sum ? <Sum key={at} sum={item.sum} /> : null)}
    {passage && <Passage one={one} item={passage} />}
    {(trail.length > 0 || looked) && <section>
      <h3>{one.kind === 'trace' ? 'What it is' : 'Where the checker looked'}</h3>
      <ul className="trail">
        {looked && <li>{looked}</li>}
        {trail.map((item, at) => <li key={at}>{item.say}{item.quote && <code>{item.quote}</code>}{isWeb(item.url) && <> <Out url={item.url} /></>}</li>)}
      </ul>
    </section>}
    {named.length > 0 && <ol className="named">{named.map((item, at) => <li key={at}>
      <span>{item.say.replace(/:$/, '')}{item.at && show && <button className="plain" onClick={() => show(item.at!)}>Show it</button>}</span><q>{item.quote}</q>
    </li>)}</ol>}
    {search && <a className="button" href={search.url} target="_blank" rel="noreferrer">Search the web for it<Icon name="out" /></a>}
  </div>
}

const Out = ({ url }: { url: string }) => <a className="out" href={url} target="_blank" rel="noreferrer">{linkName(url)}<Icon name="out" /></a>

function Work({ item, said }: { item: Evidence; said: string }) {
  const { title, authors, year, where, from, differs } = item.work!, close = differs.includes('title'), years = [...new Set(yearsIn(said))]
  const rows = [
    ['Title', title, close, ''],
    ['Authors', authors.length > 6 ? `${authors.slice(0, 5).join(', ')} and ${authors.length - 5} more` : authors.join(', '), differs.includes('authors'), 'Not the names in the report'],
    ['Year', year ? String(year) : '', differs.includes('year'), years.length ? `The report says ${years[0]}` : 'Not the year in the report'],
    ['Published in', where ?? '', false, ''],
  ] as const
  return <section>
    <h3>{close ? `The closest title in ${from}` : `What ${from} has`}</h3>
    <dl className="work-table">{rows.map(([name, value, off, why]) => value && <div key={name} className={off ? 'off' : ''}>
      <dt>{name}</dt><dd>{value}{off && why && <small>{why}</small>}</dd>
      {/* With another title, nobody has compared the rest. */}
      {(off || (!close && name !== 'Published in')) && <Sign status={off ? 'missing' : 'found'} />}
    </div>)}</dl>
    {isWeb(item.url) && <Out url={item.url} />}
  </section>
}

function Passage({ one, item }: { one: Finding; item: Evidence }) {
  const { two, before, after } = compareWords(one.text, item.quote!)
  return <section>
    <h3>{one.status === 'found' ? 'The same words in the source' : 'What the source says'}</h3>
    <blockquote className="said source"><p>{before && <span className="around">{before.split(' ').slice(-14).join(' ')} </span>}<Words pieces={two} />{after && <span className="around"> {after.split(' ').slice(0, 14).join(' ')}</span>}</p></blockquote>
    {isWeb(item.url) && <Out url={item.url} />}
  </section>
}

function Sum({ sum: { rows, all, said, off } }: { sum: NonNullable<Evidence['sum']> }) {
  return <section>
    <h3>The figures above it</h3>
    <table className="sum"><tbody>
      {rows.map(([name, figure], at) => <tr key={at}><th scope="row">{name}</th><td>{figure}</td></tr>)}
      <tr className="all"><th scope="row">They add up to</th><td>{all}</td></tr>
      <tr className="off"><th scope="row">The report says</th><td>{said}</td></tr>
      <tr><th scope="row">Difference</th><td>{off}</td></tr>
    </tbody></table>
  </section>
}
