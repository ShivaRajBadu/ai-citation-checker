import { NoAnswer } from './check/catalogue.ts'
import { checkQuote, quotesIn } from './check/quote.ts'
import { checkLink, checkSource, linksOf, parts } from './check/source.ts'
import { checkTotals } from './check/total.ts'
import { findTraces } from './check/trace.ts'
import { isLaw, lawIn, meant, plain, titleIn } from './check/match.ts'
import { looksLikeSource, numbersIn } from './read/entries.ts'
import type { Doc, Entry } from './read/types.ts'
import { many } from './site.ts'
import { MARK, shorten, squash, unmark, words, yearsIn } from './text.ts'
import type { Finding } from './types.ts'

/** In a Word file, note 2 and number 2 of the source list are two different things. */
export const nameOf = (label: string) => label.replace(/^(?:foot|end)note-?/i, 'note ')

type Cited = { part: Entry; labels: string[]; page?: number; on: NonNullable<Finding['also']> }
type Told = (findings: Finding[], done: number, all: number) => void | Promise<void>

/** Runs every check on a report that has been read, and tells how far it is after each one. */
export async function runChecks(doc: Doc, told: Told = () => {}): Promise<{ findings: Finding[]; silent: string[] }> {
  const findings: (Finding | undefined)[] = [], silent = new Set<string>()
  const jobs: { base: Omit<Finding, 'status' | 'say' | 'evidence'>; job: () => Promise<Pick<Finding, 'status' | 'say' | 'evidence'>>; cited?: Cited }[] = []
  const add = (base: Omit<Finding, 'id' | 'status' | 'say' | 'evidence'>, job: (typeof jobs)[number]['job'], cited?: Cited) => jobs.push({ base: { id: String(jobs.length + 1), ...base }, job, cited })

  // The same source named in ten footnotes, each time with another page number, is one source.
  const seen = new Map<string, Cited>(), starts = new Map<string, Cited>(), from = new Map<Entry, Cited[]>(), bare = new Map<string, Entry>()
  doc.entries.forEach((entry, at) => {
    const own: Cited[] = [], real = meant(doc.entries, at)
    from.set(entry, own)
    const name = (one: Cited, text = entry.text) => {
      own.push(one)
      one.on.push({ label: entry.label, page: entry.page, text: unmark(text) })
      if (entry.label && !one.labels.includes(entry.label)) one.labels.push(entry.label)
    }
    // "Ibid." is one more note to the same source.
    if (real && real !== entry && from.get(real)!.length) return from.get(real)!.forEach(one => name(one))
    if (real && !looksLikeSource(real.text) && !isLaw(real.text) && !linksOf(real).length) {
      const key = `${entry.label} ${squash(entry.text)}`, first = bare.get(key)
      if (!first || (entry.page ?? Infinity) < (first.page ?? Infinity)) bare.set(key, entry)
      return
    }
    for (const part of parts(entry)) {
      const title = titleIn(part.text), [year] = yearsIn(part.text)
      const law = isLaw(part.text) && !linksOf(part).length
      const key = law ? squash(lawIn(part.text)) : title && words(title).length >= 4 && year ? `${squash(title)} ${year}` : squash(plain(part.text)).slice(0, 300)
      // The list at the end and the footnote may write the same source a little differently, under the same number.
      const start = title ? `${entry.label?.replace(/^\D+/, '')} ${squash(title).slice(0, 40)}` : ''
      const twin = seen.get(key) ?? (entry.label && start ? starts.get(start) : undefined)
      if (twin) {
        name(twin, part.text)
        // The page where the report first uses it says more than the page of the list at the end.
        if (part.page && part.page < (twin.page ?? Infinity)) twin.page = part.page
        twin.part.links = [...new Set([...twin.part.links, ...part.links])]
        continue
      }
      const one: Cited = { part: { ...part }, labels: [], page: part.page, on: [] }
      name(one, part.text)
      seen.set(key, one)
      starts.set(start, one)
      add({ kind: 'source', text: unmark(part.text), page: part.page, under: part.under }, () => checkSource(one.part), one)
    }
  })
  // Notes that only explain something are named together, not one by one.
  if (bare.size) add({ kind: 'source', text: `${many(bare.size, 'note gives', 'notes give')} no year, link or page number.`, ours: true }, async () => ({
    status: 'unchecked', say: `There was nothing to look ${bare.size === 1 ? 'it' : 'them'} up by. If ${bare.size === 1 ? 'it' : 'one'} names a source, check that yourself.`,
    evidence: [...bare.values()].map(note => ({ say: `${doc.kind === 'docx' && /^\d/.test(note.label ?? '') ? 'Source' : 'Note'} ${note.label?.replace(/^\D+/, '') ?? ''}${note.page ? `, page ${note.page}` : ''}:`, quote: shorten(note.text, 240) })),
  }))
  if (doc.unread) add({ kind: 'source', text: 'The source list couldn’t be read.', page: doc.unread, ours: true }, async () => ({
    status: 'unchecked', say: 'Its layout doesn’t show where one source ends and the next one starts, so none of them were checked. Look at them yourself.', evidence: [],
  }))
  const lost = missing(doc)
  const single = lost.length === 1 && !lost[0].includes('–')
  if (lost.length) add({ kind: 'source', text: `${single ? 'Note' : 'Notes'} ${new Intl.ListFormat('en-GB').format(lost)} ${single ? 'wasn’t' : 'weren’t'} found.`, ours: true }, async () => ({
    status: 'unchecked', say: `The checker couldn’t see where ${single ? 'this note starts, so sources in it' : 'these notes start, so sources in them'} may not have been checked. Look at ${single ? 'it' : 'them'} yourself.`, evidence: [],
  }))
  const listed = new Set(doc.entries.flatMap(linksOf).map(squash)), linked = new Set<string>()
  for (const link of doc.links) {
    if (!/^https?:/i.test(link.url) || listed.has(squash(link.url)) || linked.has(squash(link.url))) continue
    linked.add(squash(link.url))
    add({ kind: 'link', text: link.url, page: link.page, under: link.under }, () => checkLink(link.url))
  }
  const quotes = quotesIn(doc.paras, doc.entries), loose = quotes.filter(quote => !quote.entry)
  for (const quote of quotes) if (quote.entry) add({ kind: 'quote', text: shorten(quote.text, 900), page: quote.page, under: quote.under }, () => checkQuote(quote))
  // Interviews and screen texts are quoted without a source. They are named once, not one by one.
  if (loose.length) add({ kind: 'quote', text: `${many(loose.length, 'quote has', 'quotes have')} no source next to ${loose.length === 1 ? 'it' : 'them'}.`, ours: true }, async () => ({
    status: 'unchecked', say: 'There’s nothing to compare these with. Make sure somebody really said or wrote them.',
    evidence: loose.slice(0, 40).map(quote => ({ say: quote.page ? `Page ${quote.page}:` : 'In the report:', quote: shorten(quote.text, 240) })),
  }))
  const ready = [...findTraces(doc).map((one, at) => ({ id: `a${at + 1}`, ...one })), ...doc.tables.flatMap(checkTotals).map((one, at) => ({ id: `t${at + 1}`, ...one }))]

  let done = 0
  const all = jobs.length
  const list = (): Finding[] => [...findings.filter(one => one !== undefined), ...ready]
  await told(list(), 0, all)
  // Everything starts at once. Each catalogue and website has its own queue, so a slow one holds up nothing else.
  await Promise.all(jobs.map(async ({ base, job, cited }, at) => {
    const result = await job().catch((problem): Pick<Finding, 'status' | 'say' | 'evidence'> => {
      if (problem instanceof NoAnswer) silent.add(problem.catalogue)
      return { status: 'unchecked', say: problem instanceof NoAnswer ? `${problem.message} Try again later.` : 'Something went wrong with this one, so check it yourself.', evidence: [] }
    })
    const labels = cited?.labels.map(nameOf).sort((one, two) => parseInt(one.replace(/^\D+/, '')) - parseInt(two.replace(/^\D+/, ''))).join(', ')
    findings[at] = { ...base, page: cited?.page ?? base.page, label: labels || undefined, also: cited && cited.on.length > 1 ? cited.on : undefined, ...result }
    await told(list(), ++done, all)
  }))
  return { findings: list(), silent: [...silent] }
}

/** The notes that weren't found, although the count or a raised number in the text says they exist. Neighbours are put together: 5, 12–14. */
function missing(doc: Doc): string[] {
  const have = new Set(doc.entries.map(entry => Number(entry.label)).filter(Boolean)), out: [number, number][] = []
  const raised = [...new Set(doc.paras.flatMap(para => [...para.text.matchAll(MARK)].flatMap(([, label]) => numbersIn(label))))]
  // A stray figure read as a number says nothing about the ones before it, so at least half of them must be there.
  let last = Math.max(0, ...[...have].filter(number => [...have].filter(one => one <= number).length >= Math.max(3, number * 0.5)))
  // Notes are raised in the text in their own order. A small 4 that comes before the 3 belongs to a name or a formula.
  while (have.has(last + 1) || raised.indexOf(last + 1) > raised.indexOf(last)) last++
  for (let number = 1; number <= last; number++) if (!have.has(number)) { if (out.at(-1)?.[1] === number - 1) out.at(-1)![1] = number; else out.push([number, number]) }
  return out.flatMap(([from, to]) => (to - from > 1 ? [`${from}–${to}`] : from === to ? [String(from)] : [String(from), String(to)]))
}
