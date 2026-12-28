import type { Entry, Para } from '../read/types.ts'
import { closest, MARK, shorten, squash, unmark, words } from '../text.ts'
import type { Finding } from '../types.ts'
import { open, openCopy, type Opened } from './open.ts'
import { meant } from './match.ts'
import { doiIn } from '../text.ts'
import { linksOf } from './source.ts'

export type Quote = { text: string; page?: number; under?: string; entry?: Entry }

const CURLY = /“([^“”]{30,1200})”/g, SINGLE = /(?:^|[\s(—–])‘((?:[^‘’]|’(?=\p{L})){40,1200})’(?!\p{L})/gu, STRAIGHT = /(?:^|[\s(—–])"([^"]{30,1200})"/g

/** Finds quotations of eight words or more, and the source each one points to. */
export function quotesIn(paras: Para[], entries: Entry[]): Quote[] {
  const byLabel = Map.groupBy(entries.map((entry, at) => ({ entry, real: meant(entries, at) ?? entry })).filter(one => one.entry.label), one => one.entry.label!)
  // Where every chapter counts from 1 again, the note stands on the same page, or in the list that comes next.
  const labelled = (label: string, page = 0) => {
    const all = byLabel.get(label) ?? [], pageOf = (one: (typeof all)[number]) => one.entry.page ?? 0
    const own = all.find(one => pageOf(one) === page) ?? all.find(one => pageOf(one) > page) ?? all.at(-1)
    // The footnote and the list at the end can hold the same source, and only one of them the link.
    const start = squash(own?.real.text ?? '').slice(0, 30)
    return (own && !linksOf(own.real).length && all.find(one => linksOf(one.real).length && squash(one.real.text).startsWith(start)) || own)?.real
  }
  const out: Quote[] = [], listed = entries.map(entry => squash(entry.text))
  for (const para of paras) {
    if (para.listed) continue
    const spots: [number, number][] = []
    for (const kind of [CURLY, SINGLE, STRAIGHT]) for (const found of para.text.matchAll(kind)) {
      const start = found.index, end = start + found[0].length
      if (spots.some(([from, to]) => start < to && end > from) || words(unmark(found[1])).length < 8) continue
      spots.push([start, end])
      // The title of a source also stands between quotation marks.
      const plain = squash(unmark(found[1]))
      if (listed.some(entry => entry.includes(plain))) continue
      out.push({ text: unmark(found[1]), page: para.page, under: para.under, entry: sourceOf(para.text, start, end, entries, label => labelled(label, para.page)) })
    }
  }
  return out
}

function sourceOf(text: string, start: number, end: number, entries: Entry[], labelled: (label: string) => Entry | undefined): Entry | undefined {
  const next = text.slice(end, end + 160), stop = next.search(/[.!?]["”’)]*\s+\p{Lu}/u)
  // The number may stand after the full stop that ends the sentence.
  const after = stop < 0 ? next : next.slice(0, stop + 8)
  const label = after.match(new RegExp(MARK.source))?.[1] ?? after.match(/\[(\d{1,3})[\],–-]/)?.[1]
  const own = label && labelled(label.split(/[,–-]/)[0])
  if (own) return own
  // "(SSC, 2013, p. 34)" right after the quote is its own source. Before the quote, the nearest one counts.
  const cited = (part: string) => [...part.matchAll(/(\p{Lu}[\p{L}’'-]{2,})[^()]{0,40}?\(?,?\s*((?:19|20)\d{2}[a-rt-z]?)\)?/gu)]
  for (const [, name, year] of [...cited(after), ...cited(text.slice(Math.max(0, start - 160), start)).reverse()]) {
    // The first year of a source is its own. "Retrieved 17 June 2018" isn't. With two sources that fit, nobody can say which one is meant.
    const hits = entries.filter(entry => { const own = entry.text.match(/\b(?:1[89]|20)\d{2}[a-rt-z]?\b/); return own?.[0] === year && entry.text.slice(0, own.index).includes(name) })
    if (hits.length) return hits.length === 1 || new Set(hits.map(hit => squash(hit.text))).size === 1 ? hits[0] : undefined
  }
  return undefined
}

/** Opens the source and looks for the exact words. */
export async function checkQuote(quote: Quote): Promise<Pick<Finding, 'status' | 'say' | 'evidence'>> {
  if (!quote.entry) return { status: 'unchecked', say: 'No source is given next to this quote.', evidence: [] }
  const name = shorten(unmark(quote.entry.text), 140)
  const doi = doiIn(quote.entry.text)
  const urls = [...linksOf(quote.entry), ...(doi ? [`https://doi.org/${doi}`] : [])].slice(0, 3)
  if (!urls.length) return { status: 'unchecked', say: 'Its source has no link, so the words couldn’t be compared.', evidence: [{ say: `Source given: ${name}` }] }
  let near: { url: string; text: string; score: number } | null = null, read = 0, whole = false
  for (const url of urls) {
    let page: Opened = await open(url), at = url
    if (page.state !== 'open' && page.copy) { at = page.copy.url; page = await openCopy(page.copy) }
    if (page.state !== 'open' || (page.text?.length ?? 0) < 400) continue
    read++
    whole ||= !!page.whole
    const where = find(page.text!, quote.text)
    if (where) return { status: 'found', say: 'The source has these exact words.', evidence: [{ say: 'From the source:', quote: where, url: at }] }
    const close = closest(page.text!, quote.text)
    if (close && (!near || close.score > near.score)) near = { url: at, ...close }
  }
  if (!read) return { status: 'unchecked', say: 'The source couldn’t be opened, so compare these words yourself.', evidence: [{ say: `Source given: ${name}`, url: urls[0] }] }
  // The page may only announce a longer document, or show an article's summary and its references. The words can stand in the rest.
  if (!whole && (near?.score ?? 0) < 0.5) return {
    status: 'look', say: 'The page the report points to doesn’t have these words. Look for them in the documents it leads to.',
    evidence: [{ say: `Source given: ${name}`, url: near?.url ?? urls[0] }],
  }
  return {
    status: 'missing', say: 'These words aren’t on the page the report points to.',
    evidence: near && near.score >= 0.5 ? [{ say: 'The closest passage there:', quote: near.text, url: near.url }] : [{ say: `Nothing close to it either. Source given: ${name}`, url: near?.url ?? urls[0] }],
  }
}

/** The passage around the quoted words. Words left out with "…" or changed in [brackets] don't count against it. */
export function find(text: string, quote: string): string | null {
  const pieces = quote.split(/\s*(?:\[?(?:…|\.\s?\.\s?\.)\]?|\[[^\]]{0,60}\])\s*/).map(squash).filter(piece => piece.length >= 8)
  if (!pieces.length) return null
  const places: number[] = []
  let flat = ''
  for (let at = 0; at < text.length; at++) { const add = squash(text[at]); for (let one = 0; one < add.length; one++) places.push(at); flat += add }
  let from = 0, first = -1, last = -1
  for (const piece of pieces) {
    const at = flat.indexOf(piece, from)
    if (at < 0) return null
    if (first < 0) first = at
    from = last = at + piece.length
  }
  return shorten(text.slice(Math.max(0, places[first] - 60), Math.min(text.length, (places[last - 1] ?? text.length) + 60)).replace(/^\S*\s/, ''), 700)
}
