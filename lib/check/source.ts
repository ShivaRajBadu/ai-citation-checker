import type { Entry } from '../read/types.ts'
import { addressesIn, bare, contains, doiIn, shorten, squash, unmark, words, yearsIn } from '../text.ts'
import type { Evidence, Finding, Status } from '../types.ts'
import { byDoi, inBooks, inCrossref, inOpenAlex, inPubmed, NoAnswer, type Work } from './catalogue.ts'
import { best, bookIn, compare, isBook, isBackReference, isLaw, isPrivate, isPublished, type Match, nearest, plain, titleIn } from './match.ts'
import { open, openCopy, type Opened } from './open.ts'

type Result = Pick<Finding, 'status' | 'say' | 'evidence' | 'asked'>

export const linksOf = (entry: Entry) =>
  [...new Set((entry.links.length ? entry.links.map(bare) : addressesIn(entry.text)).filter(url => /^https?:\/\//i.test(url) && !/^https?:\/\/(dx\.)?doi\.org\//i.test(url)))]

const cite = (work: Work) => `“${work.title}”${work.authors.length ? `, ${work.authors.slice(0, 3).join(', ')}${work.authors.length > 3 ? ' and others' : ''}` : ''}${work.year ? `, ${work.year}` : ''}${work.where ? `, ${work.where}` : ''}`

/** The same as cite(), in parts, so that they can be set beside what the report says. */
const side = ({ title, authors, year, where, from }: Work, differs: NonNullable<Evidence['work']>['differs']) => ({ title, authors: authors.slice(0, 12), year, where, from, differs })

/** Footnotes often hold several sources, parted by semicolons. Each is checked by itself. */
export function parts(entry: Entry): Entry[] {
  let pieces = entry.text.split(/;\s*(?=(?:see (?:also )?)?[\p{Lu}‘“"])/u)
  if (pieces.length < 2 || !pieces.every(piece => words(piece).length >= 4 && (yearsIn(piece).length > 0 || /https?:/.test(piece)))) {
    // Law style parts them with a full stop: "Author, Title (Publisher, 2002) 5–7. Author, Title (Publisher, 2004)."
    pieces = entry.text.split(/(?<=\((?:[^()]*\D)?(?:19|20)\d{2}\)[^().]{0,14})\.\s+(?=\p{Lu})/u)
    // "Davis, C. G. (2025). Title": after a name that ends in a full stop, the year only introduces the title.
    if (pieces.length < 2 || pieces.some(piece => /\.\s*\((?:19|20)\d{2}[^()]*\)$/.test(piece)) || !pieces.every(piece => words(piece).length >= 6 && /\([^()]*(19|20)\d{2}\)/.test(piece))) return [entry]
  }
  const addresses = addressesIn(entry.text)
  return pieces.map(piece => {
    const own = addressesIn(piece)
    return { ...entry, text: piece.trim(), links: entry.links.filter(link => own.length && (addresses.length === entry.links.length ? own.includes(addresses[entry.links.indexOf(link)]) : own.some(url => squash(link).startsWith(squash(url).slice(0, 24))))) }
  })
}

/** Looks for one source everywhere it could be, and says plainly what turned up. */
export async function checkSource(entry: Entry): Promise<Result> {
  const text = unmark(entry.text), evidence: Evidence[] = [], asked: string[] = []
  const title = titleIn(text), published = isPublished(text), law = isLaw(text)
  const done = (status: Status, say: string): Result => {
    if (status !== 'found') evidence.push({ say: 'Look for it yourself.', url: `https://duckduckgo.com/?q=${encodeURIComponent(title ? `"${title}"` : text.slice(0, 180))}` })
    return { status, say, evidence, asked: asked.length ? asked : undefined }
  }
  if (isPrivate(text)) return { status: 'unchecked', say: 'This is an unpublished document, so only you can check it.', evidence }
  if (isBackReference(text)) return { status: 'unchecked', say: 'This note points to another one, and that one wasn’t found. Check it yourself.', evidence }
  // Only a DOI that is written as one can be wrong. In the address of a publisher's page, more words may follow it.
  const written = doiIn(text.replace(/https?:\/\/(?!(?:dx\.)?doi\.org)\S+/gi, ' ')) ?? entry.links.filter(url => /\/\/(dx\.)?doi\.org\//i.test(url)).map(doiIn).find(Boolean) ?? null
  const doi = written ?? [text, ...entry.links].map(doiIn).find(Boolean) ?? null
  const silent = new Set<string>(), seen: Work[] = []
  const quietly = async <T>(job: Promise<T>): Promise<T | null> => {
    try { return await job } catch (problem) { silent.add(problem instanceof NoAnswer ? problem.catalogue : 'One of the catalogues'); return null }
  }
  let limited = false
  const pages = Promise.all(linksOf(entry).slice(0, 3).map(async url => ({ url, page: await open(url) })))

  let match: Match | null = null, badDoi = ''
  if (doi) {
    let record = await quietly(byDoi(doi))
    if (record === null && !silent.size && /\/.+\//.test(doi)) record = await quietly(byDoi(doi.replace(/\/[^/]*$/, '')))
    if (record === null && written && !silent.size) { badDoi = 'Its DOI was never registered'; evidence.push({ say: `Nobody has registered the DOI ${doi}.`, url: `https://doi.org/${doi}` }) }
    // Some notes are only a DOI. It says itself what it stands for.
    else if (record?.work && !title && words(text.replace(/\S*10\.\d{4,9}\/\S+/g, '')).length < 4) match = { work: record.work, same: true, differs: [] }
    else if (record?.work) {
      // A DOI points to one work only, so there the title may be written with more or fewer words around it.
      match = compare(text, title, record.work) ?? compare(text, null, record.work)
      if (!match && written) { badDoi = 'Its DOI leads to something else'; evidence.push({ say: `The DOI ${doi} belongs to ${cite(record.work)}.`, url: record.work.url, work: side(record.work, ['title']) }) }
    }
  }
  // Takes the question, not the answer: once the source is found, nobody else needs to be asked.
  const more = async (name: string, ask: () => Promise<Work[]>) => {
    if (match?.same) return
    const found = await quietly(ask())
    if (!found) return
    asked.push(name)
    seen.push(...found)
    const next = best(text, title, found)
    if (next && (next.same || !match)) match = next
  }
  if (title && !law && (published || !linksOf(entry).length)) await more('PubMed', () => inPubmed(title))

  const opened = await pages
  let shown: { url: string; page: Opened } | undefined
  if (title) for (const one of opened) {
    if (shown) break
    if (one.page.state === 'open' && (shows(one.page, title) || callsItself(one.page, title, text))) shown = one
    else if (one.page.state !== 'open' && one.page.copy && !match?.same) {
      const copy = await openCopy(one.page.copy)
      if (copy.state === 'open' && (shows(copy, title) || callsItself(copy, title, text))) shown = { url: one.page.copy.url, page: { ...one.page, state: one.page.state } }
    }
  }
  if (!match?.same && !shown && !law && title && (published || !opened.length)) {
    const quick = await quietly(inOpenAlex(title))
    if (quick) await more('OpenAlex', async () => quick)
    else limited = true
    if (!match?.same && isBook(text)) await more('Open Library', () => inBooks(title))
    // Crossref is slow and holds published work only, so government papers and web pages aren't worth the wait.
    if (!match?.same && published) await more('Crossref', () => inCrossref(title, text))
  }

  // Policies and factsheets have titles that many offices use. Only a full match says something about those.
  const found = published || (match as Match | null)?.same ? match as Match | null : null
  for (const { url, page } of opened) evidence.push({ say: linkSays(page), url: page.copy && page.state !== 'open' ? page.copy.url : url })
  const gone = opened.filter(one => one.page.state === 'gone'), shut = opened.filter(one => one.page.state === 'shut'), open_ = opened.filter(one => one.page.state === 'open')
  if (found) evidence.unshift({ say: `${found.same ? 'Found in' : 'Closest match in'} ${found.work.from}: ${cite(found.work)}.`, url: found.work.url, work: side(found.work, found.same ? [] : found.differs) })

  if (found?.same) {
    if (badDoi) return done('look', `This source exists, but ${lower(badDoi)}.`)
    if (gone.length && !open_.length) return done('look', 'This source exists, but the link no longer works.')
    return done('found', `Found in ${found.work.from}.`)
  }
  if (shown) {
    if (badDoi) return done('look', `The link shows this source, but ${lower(badDoi)}.`)
    if (shown.page.state === 'gone') return done('look', 'The page is gone. The Internet Archive has a copy that shows this source.')
    return done('found', shown.page.state === 'open' ? 'The link opens and shows this source.' : 'The site blocks automatic visits, but the Internet Archive’s copy shows this source.')
  }
  if (found) return done('look', `A work with this title exists, but ${found.differs.map(what => what === 'authors' ? 'by other people' : 'from another year').join(' and ')}.`)

  // Chapters are often in no catalogue, but the book they stand in is.
  const book = !law && !found ? bookIn(text) : null
  const host = book ? best(text, book, [...await quietly(inBooks(book)) ?? [], ...await quietly(inOpenAlex(book)) ?? []]) : null
  if (host) {
    evidence.unshift({ say: `The book is in ${host.work.from}: ${cite(host.work)}.`, url: host.work.url })
    return done('look', 'The book exists, but no catalogue lists this chapter. Check that the chapter is in it.')
  }

  const close = nearest(title, seen)
  if (close) evidence.push({ say: `The closest title in ${close.from} is ${cite(close)}.`, url: close.url, work: side(close, ['title']) })
  if (silent.size) return done('unchecked', `${[...silent].join(' and ')} didn’t answer, so this source hasn’t been checked. Try again later.`)
  if (law) return open_.length ? done('found', 'The link opens. Laws and court cases aren’t in the catalogues, so check the details yourself.') : done('unchecked', 'Laws and court cases aren’t in the catalogues this tool can search.')
  // Without the largest catalogue, silence doesn’t mean that nobody knows a title.
  const absent: Status = limited ? 'look' : 'missing'
  // Books are looked up in Open Library and articles aren't, so only those that were asked are named.
  const names = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(asked), spent = 'OpenAlex, the largest catalogue, takes no more free searches today'
  const where = limited ? `${names}. ${spent}` : 'any of the catalogues'
  if (badDoi) {
    // A DOI that was never registered says enough without OpenAlex.
    if (limited) evidence.push({ say: `${spent}, so it wasn’t asked.` })
    return done('missing', `${badDoi}, and the title isn’t in ${limited ? names : 'any of the catalogues'}.`)
  }
  if (open_.length) {
    if (open_.some(one => one.page.front)) return done('look', 'The link now leads to the site’s front page.')
    if (!open_.some(one => isRead(one.page))) return done('unchecked', 'The link opens, but its text can’t be read by a program, so look at it yourself.')
    if (!title) return done('found', 'The link opens.')
    return published ? done(absent, `The link leads to something else, and the title isn’t in ${where}.`) : done('look', 'The link opens, but this title isn’t on the page.')
  }
  if (shut.length) return done(published ? 'look' : 'unchecked', published ? `The site blocks automatic visits, and the title isn’t in ${where}.` : 'The site blocks automatic visits, so open this one yourself.')
  if (gone.length && !published && gone.some(one => one.page.noArchive)) return done('look', 'The link doesn’t work, and the Internet Archive didn’t answer, so nobody can say yet whether the page ever existed.')
  if (gone.length && !published && gone.some(one => one.page.copy)) return done('look', 'The link no longer works. The Internet Archive has a copy, but this title isn’t on it.')
  if (gone.length) return done(published ? absent : 'missing', published ? `The link doesn’t work, and the title isn’t in ${where}.` : 'The link doesn’t work, and the Internet Archive has no copy that shows this source.')
  if (published || /publish/i.test(text)) return title ? done(absent, limited ? `There’s no link, and the title isn’t in ${where}.` : 'This title isn’t in any of the catalogues, and there’s no link.') : done('unchecked', 'This one couldn’t be read well enough to look it up, so check it yourself.')
  return done('unchecked', 'There’s no link, and this kind of source isn’t in the catalogues.')
}

const lower = (text: string) => text[0].toLowerCase() + text.slice(1)

const nameOf = (page: Opened) => (page.title ?? '').split(' | ').map(part => part.trim()).find(part => words(part).length > 1) ?? ''
const isRead = (page: Opened) => (page.text?.length ?? 0) >= 200

/** Are the telling words of the title in the page's own title? "TCF" stands for "Targeted Compliance Framework". */
function namesIt(name: string, title: string) {
  const wanted = words(title).filter(word => (word.length > 3 || /^\d+$/.test(word)) && !/^(page|report|paper|home)$/.test(word)), all = words(title), has = new Set(words(name))
  for (const [short] of name.matchAll(/\b\p{Lu}{2,6}\b/gu)) {
    const at = all.map(word => word[0]).join('').indexOf(short.toLowerCase())
    if (at >= 0) for (const word of all.slice(at, at + short.length)) has.add(word)
  }
  return new Set(wanted).size >= 4 && wanted.filter(word => has.has(word)).length >= wanted.length * 0.9
}

/** "Cabinet Office, Public Bodies 2020": without a bracket or a full stop, nobody can tell where the author ends and the title starts.
 *  Then a part after the first counts when the page calls itself that. The name of an office doesn't, since it stands on all of its pages. */
function callsItself(page: Opened, title: string, text: string) {
  if (!squash(plain(text)).startsWith(squash(title))) return false
  const name = squash(page.title ?? '')
  return title.split(/,\s+/).slice(1).some(part => words(part).length >= 3 && squash(part).length >= 14 && !OFFICE.test(part) && name.includes(squash(part)))
}
const OFFICE = /\b(offices?|departments?|ministry|commission(er)?|agency|council|committee|authority|institute|cent(re|er)|university|association|society|foundation|organi[sz]ation|services?|bureau|bank|board|college|school|press|journal|review|magazine|news)\b/i

/** Does the page name this title, in its heading or in its text? */
const shows = (page: Opened, title: string) => {
  const wanted = title.split(/\s[|–—]\s/)[0]
  if (words(wanted).length < 3) return squash(page.title ?? '').includes(squash(wanted)) && squash(wanted).length > 5
  return contains(page.title ?? '', wanted) >= 0.85 || namesIt(page.title ?? '', title) || squash(page.text ?? '').includes(squash(wanted)) || squash(page.text ?? '').includes(squash(wanted.split(/[:?]\s/)[0]) + 'x'.repeat(words(wanted.split(/[:?]\s/)[0]).length >= 5 ? 0 : 1))
}

export function linkSays(page: Opened) {
  const copy = page.copy ? ` The Internet Archive has a copy from ${page.copy.date}.`
    : page.noArchive ? ' The Internet Archive didn’t answer when asked for a copy.' : page.state === 'gone' ? ' The Internet Archive has no copy.' : ''
  if (page.state === 'open') return !isRead(page) ? `${page.why} Its text can’t be read by a program.` : nameOf(page) ? `${page.why} The page is called “${shorten(nameOf(page), 160)}”.` : page.why
  return page.why + copy
}

/** A link in the running text: does it open, and was there ever a page? */
export async function checkLink(url: string): Promise<Result> {
  const page = await open(url)
  const evidence: Evidence[] = [{ say: linkSays(page), url: page.copy && page.state !== 'open' ? page.copy.url : url }]
  if (page.state === 'open') return { status: page.front ? 'look' : 'found', say: page.why, evidence }
  if (page.state === 'shut') return { status: 'unchecked', say: page.copy ? 'The site blocks automatic visits. The Internet Archive has a copy.' : page.why, evidence }
  if (page.copy) return { status: 'look', say: 'The link no longer works, but the page did exist.', evidence }
  if (page.noArchive) return { status: 'look', say: 'The link doesn’t work. The Internet Archive didn’t answer, so check again later.', evidence }
  return { status: 'missing', say: 'The link doesn’t work, and the Internet Archive has no copy.', evidence }
}
