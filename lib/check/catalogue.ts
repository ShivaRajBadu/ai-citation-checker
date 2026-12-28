import { remember } from '../keep.ts'
import { Lane, wait } from '../lane.ts'
import { unmark, words } from '../text.ts'
import { visit } from './visit.ts'

export type Work = { title: string; also: string[]; authors: string[]; year?: number; where?: string; url: string; from: string }

/** A catalogue that didn't answer. The checker then says "not checked", never "not found". */
export class NoAnswer extends Error {
  readonly catalogue: string
  constructor(catalogue: string) { super(`${catalogue} didn’t answer.`); this.catalogue = catalogue }
}

// Crossref lets people who leave a contact address ask faster.
const contact = process.env.CONTACT_EMAIL?.trim()
const lanes = { crossref: contact ? new Lane(3, 350) : new Lane(1, 1050), pubmed: new Lane(2, 380), doi: new Lane(4, 220), books: new Lane(1, 1000), openalex: new Lane(4, 150) }

async function ask(lane: Lane, name: string, url: string, accept = 'application/json'): Promise<{ status: number; body: string }> {
  for (let go = 0; ; go++) {
    const answer = await lane.run(() => visit(url, { accept, time: 45_000, most: 4 * 1024 * 1024 })).catch(() => null)
    if (answer && (answer.status < 400 || answer.status === 404)) return { status: answer.status, body: answer.body.toString() }
    if (go >= 2) throw new NoAnswer(name)
    await wait(answer?.status === 429 ? 8000 * (go + 1) : 2500 * (go + 1))
  }
}

type Csl = { title?: string | string[]; subtitle?: string[]; author?: { family?: string; literal?: string; name?: string }[]; issued?: { 'date-parts'?: (number | null)[][] }; 'container-title'?: string | string[]; publisher?: string; DOI?: string }

function fromCsl(item: Csl, from: string): Work | null {
  const title = clean(Array.isArray(item.title) ? item.title[0] : item.title)
  if (!title) return null
  const under = clean(item.subtitle?.[0])
  const main = title.split(/[:?]\s|\s?[–—]\s?/)[0]
  const where = clean(Array.isArray(item['container-title']) ? item['container-title'][0] : item['container-title']) || item.publisher
  return {
    title: under && !title.includes(under) ? `${title}: ${under}` : title,
    also: [title, ...(main !== title && words(main).length >= 5 ? [main] : [])],
    authors: (item.author ?? []).map(one => one.family ?? one.literal ?? one.name ?? '').filter(Boolean),
    year: item.issued?.['date-parts']?.[0]?.[0] ?? undefined, where, url: item.DOI ? `https://doi.org/${item.DOI}` : '', from,
  }
}

const clean = (text?: string) => (text ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()

/** What a DOI stands for. null when nobody ever registered it. */
export const byDoi = (doi: string) => remember('doi', doi, async (): Promise<{ work: Work | null } | null> => {
  const { status, body } = await ask(lanes.doi, 'The DOI register', `https://doi.org/api/handles/${encodeURI(doi)}?type=URL`)
  if (status === 404 || JSON.parse(body).responseCode === 100) return null
  try {
    const record = await ask(lanes.doi, 'The DOI register', `https://doi.org/${encodeURI(doi)}`, 'application/vnd.citationstyles.csl+json')
    const work = record.status < 400 ? fromCsl(JSON.parse(record.body), 'the DOI register') : null
    return { work: work && { ...work, url: `https://doi.org/${doi}` } }
  } catch (problem) {
    if (problem instanceof NoAnswer) throw problem
    return { work: null }
  }
})

const LITTLE = new Set('a an and are as at be by for from has have in into is it its of on or s the their to was were with among between during after before under over than that this these those how what which who does do can not no we our'.split(' '))

/** Searches PubMed for a title: medicine and health, quick and complete. */
export const inPubmed = (title: string) => remember('pubmed', title.toLowerCase(), async (): Promise<Work[]> => {
  const terms = words(title).filter(word => !LITTLE.has(word) && word.length > 1).slice(0, 14)
  if (terms.length < 3) return []
  const search = async (some: string[]) => JSON.parse((await ask(lanes.pubmed, 'PubMed',
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&term=${encodeURIComponent(some.map(word => `${word}[Title]`).join(' AND '))}`)).body).esearchresult?.idlist as string[] ?? []
  let ids = await search(terms)
  // One word read wrongly shouldn't hide a real paper.
  if (!ids.length && terms.length > 6) ids = await search([...terms].sort((one, two) => two.length - one.length).slice(0, 5))
  if (!ids.length) return []
  const { body } = await ask(lanes.pubmed, 'PubMed', `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`)
  const found = JSON.parse(body).result ?? {}
  return ids.map(id => found[id]).filter(Boolean).map((one: { uid: string; title: string; booktitle?: string; authors?: { name: string }[]; pubdate?: string; fulljournalname?: string }) => {
    const name = clean(one.title || one.booktitle).replace(/\.$/, '').replace(/^\[(.*)\]$/, '$1')
    const main = name.split(/[:?]\s/)[0]
    return {
      title: name, also: main !== name && words(main).length >= 5 ? [main] : [],
      authors: (one.authors ?? []).map(author => author.name.replace(/\s+[A-Z]{1,3}(\s+(Jr|Sr|[23]\w\w))?$/, '')),
      year: Number(one.pubdate?.match(/\d{4}/)?.[0]) || undefined, where: one.fulljournalname, url: `https://pubmed.ncbi.nlm.nih.gov/${one.uid}/`, from: 'PubMed',
    }
  })
})

/** Searches Crossref: nearly every journal, and many books and reports. Slow, but it also finds titles with a word wrong. */
export const inCrossref = (title: string, entry: string) => {
  const author = unmark(entry).match(/\p{Lu}[\p{L}’'-]{2,}/u)?.[0] ?? ''
  const text = `${title.slice(0, 220)}${title.includes(author) ? '' : ` ${author}`}`
  return remember('crossref', text.toLowerCase(), async (): Promise<Work[]> => {
    const { body } = await ask(lanes.crossref, 'Crossref', 'https://api.crossref.org/works?rows=6&select=DOI,title,subtitle,author,issued,container-title,publisher'
      + `&query.bibliographic=${encodeURIComponent(text)}${contact ? `&mailto=${encodeURIComponent(contact)}` : ''}`)
    return (JSON.parse(body).message?.items ?? []).map((item: Csl) => fromCsl(item, 'Crossref')).filter(Boolean)
  })
}

type Alex = { title?: string; publication_year?: number; doi?: string; id: string; authorships?: { author?: { display_name?: string } }[]; primary_location?: { source?: { display_name?: string } } }
const key = process.env.OPENALEX_API_KEY?.trim()
let resting = 0

/** Searches OpenAlex: journals, books, reports and theses. Quick, but free use is limited to so many searches a day. null when the limit is reached. */
export const inOpenAlex = (title: string): Promise<Work[] | null> => {
  const terms = words(title.replace(/[’']s\b/g, 's')).slice(0, 24).join(' ')
  return remember('openalex', terms, async (): Promise<Work[] | null> => {
    if (Date.now() < resting) return null
    const answer = await lanes.openalex.run(() => visit('https://api.openalex.org/works?per-page=5&select=id,doi,title,publication_year,authorships,primary_location'
      + `&search.title=${encodeURIComponent(terms)}${key ? `&api_key=${encodeURIComponent(key)}` : ''}`, { accept: 'application/json', time: 20_000 })).catch(() => null)
    if (answer?.status !== 200) {
      // Out of free searches for today, or not answering: leave it alone for a while. Crossref covers for it.
      resting = Date.now() + (answer?.status === 429 ? 3600_000 : 60_000)
      return null
    }
    return ((JSON.parse(answer.body.toString()).results ?? []) as Alex[]).filter(one => one.title).map(one => {
      const name = clean(one.title), main = name.split(/[:?]\s|\s?[–—]\s?/)[0]
      return {
        title: name, also: main !== name && words(main).length >= 5 ? [main] : [],
        authors: (one.authorships ?? []).map(each => each.author?.display_name?.trim().split(/\s+/).at(-1) ?? '').filter(Boolean),
        year: one.publication_year, where: one.primary_location?.source?.display_name, url: one.doi ?? one.id, from: 'OpenAlex',
      }
    })
  }, found => found !== null)
}

/** Searches Open Library for a book. */
export const inBooks = (title: string) => remember('books', title.toLowerCase(), async (): Promise<Work[]> => {
  const { body } = await ask(lanes.books, 'Open Library', `https://openlibrary.org/search.json?limit=5&fields=key,title,subtitle,author_name,first_publish_year,publish_year&title=${encodeURIComponent(title.split(/[:–—]/)[0])}`)
  return (JSON.parse(body).docs ?? []).map((one: { key: string; title: string; subtitle?: string; author_name?: string[]; first_publish_year?: number }) => ({
    title: one.subtitle ? `${one.title}: ${one.subtitle}` : one.title, also: [one.title],
    authors: (one.author_name ?? []).map(name => name.trim().split(/\s+/).at(-1)!), year: undefined, where: 'Open Library', url: `https://openlibrary.org${one.key}`, from: 'Open Library',
  }))
})
