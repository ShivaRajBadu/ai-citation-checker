import { join, MARK, OPEN, squash, unmark, yearsIn } from '../text.ts'
import type { Entry, Line } from './types.ts'

const HEADING = /^(?:(?:appendix|annex|chapter|section|part)\s+\w+\s*[.:–-]?\s*|\d+(?:\.\d+)*[.)]?\s*|(?:table\s+\d+\s*[:.–-]\s*)?[A-Z](?:[.)]\s*|\s+)|table\s+\d+\s*[:.–-]\s*)?(?:list of )?(references?(?: list)?|bibliography|works cited|literature cited|end\s?notes|notes|sources|citations|(?:sources|references) and (?:notes|further reading)|reference list)\s*:?$/i
const AFTER = /^(?:(?:appendix|annex|attachment|schedule)\b.{0,80}|glossary|acknowledge?ments?|about (?:the authors?|us|this report)|contacts?(?: us)?|disclaimer|index)$/i

// "B. Cases" parts a long list and belongs to no entry.
const PART = /^[A-Z][.)]\s+(?:articles|books|reports|cases|legislation|treaties|statutes|other|journals?|web ?(?:pages?|sites?)|news(?:papers?)?|primary|secondary|speeches|policies|guidelines|government|international)\b[\p{L}\s/,&-]{0,60}$/iu

const isDated = (text: string) => yearsIn(text).length > 0 || /\(\s*(?:n\.\s?d\.?|no date|undated|forthcoming|in press)\s*\)/i.test(text)

/** Does this look like the description of a source? It has a year, a web address, or a journal's volume and pages. */
export const looksLikeSource = (text: string) =>
  isDated(text) || /https?:\/\/|www\.|\bdoi\b|\bibid\b|\d+\s*\(\d+\)|\bpp?\.\s*\d+/i.test(text)

export const isListHeading = (text: string) => HEADING.test(unmark(text).trim())
export const endsList = (text: string) => AFTER.test(unmark(text).trim())

type Found = { entries: Entry[]; used: Set<Line>; /** Lines of a source list that couldn't be cut up. */ list: Set<Line>; unread?: number }

/** Finds the reference lists and the footnotes, and cuts both into entries. */
export function entriesFrom(lines: Line[]): Found {
  const body = bodyOf(lines), inside = new Set<Line>(), whole = new Set<Line>(), lists: Entry[][] = []
  let unread: number | undefined
  // A report can have a list at the end of every chapter. From the last one it goes back, and "end" is where the one before has to stop.
  for (let at = lines.length - 1, end = lines.length; at >= 0; at--) {
    if (!isListHeading(lines[at].text)) continue
    // Often the heading stands at the top of every page that the list fills, or of every second one. The list starts at the first of those.
    const heading = squash(lines[at].text)
    let largest = lines[at].size
    for (let back = at - 1; back >= 0 && lines[back].page >= lines[at].page - 2; back--) {
      if (squash(lines[back].text) === heading) { at = back; largest = Math.max(largest, lines[at].size) }
      // With a title in between, the one before belongs to another chapter. "H. Reference List" above a table called "Reference List" is no such title.
      else if (lines[back].size > Math.max(body + 1, largest) - 0.5 && !PART.test(lines[back].text.trim()) && !isListHeading(lines[back].text)) break
    }
    const rest = withoutRepeats(lines.slice(at + 1, end).filter(line => !isListHeading(line.text) && !PART.test(line.text.trim())))
    // "Notes" in small print stands under a chart and heads only the small print that follows, not the rest of the report.
    const small = largest < body - 0.6
    // Another heading of the same size starts something else.
    const stop = rest.findIndex(line => (endsList(line.text) && line.size >= lines[at].size - 1) || (small ? line.size > body - 0.6 : largest > body + 1 && line.size > largest - 0.5))
    const list = stop < 0 ? rest : rest.slice(0, stop)
    const numbered = byNumber(list), parts = numbered ?? split(list), after = new Set(numbered ? cutTail(numbered) : [])
    const good = parts.filter(part => looksLikeSource(text(part)))
    // "Notes" and "Sources" can head anything. "References" means sources, even when there are only one or two.
    const named = /reference|bibliography|cited|citations/i.test(lines[at].text)
    const few = named && good.length > 0 && good.length === parts.length && parts.every(part => part.length <= 8)
    if (parts.length >= 3 ? good.length >= parts.length * 0.5 : few) {
      // In a numbered list every number is a source, also one without a year or a link.
      lists.unshift(result(numbered ?? good).entries)
      for (const line of [lines[at], ...list]) if (!after.has(line)) inside.add(line)
      end = at
    } else if (!small && at > lines.length * 0.5) {
      // A list in a form that can't be cut up, such as a table. Its titles must not be taken for quotes.
      for (const line of list) whole.add(line)
      if (named && list.length >= 3) unread = lines[at].page
    }
  }
  const notes = result(footnotes(lines.filter(line => !inside.has(line))))
  return { entries: [...lists.flat(), ...notes.entries], used: new Set([...inside, ...notes.used]), list: whole, unread }
}

/** Takes out what stands at the same place on page after page, such as the headings of a long table. */
function withoutRepeats(lines: Line[]) {
  const key = (line: Line) => `${Math.round(line.y / 4)} ${squash(line.text)}`
  const pages = new Map<string, Set<number>>()
  for (const line of lines) pages.set(key(line), (pages.get(key(line)) ?? new Set()).add(line.page))
  // A caption moves up and down with the length of the table, so its height says nothing. It stands on most pages, once.
  const same = Map.groupBy(lines, line => squash(line.text)), all = new Set(lines.map(line => line.page)).size
  const caption = (line: Line) => { const twins = same.get(squash(line.text))!, on = new Set(twins.map(one => one.page)).size; return on >= 3 && on === twins.length && on > all * 0.5 }
  return lines.filter(line => pages.get(key(line))!.size < 3 && !caption(line))
}

function result(parts: Line[][]) {
  const used = new Set(parts.flat())
  const entries = parts.map((part): Entry => {
    const whole = text(part)
    const label = whole.match(START)
    return {
      label: label ? (label[1] ?? label[2] ?? label[3]) : undefined,
      text: unmark(label ? whole.slice(label[0].length) : whole), page: part[0].page, links: [...new Set(part.flatMap(line => line.links))],
    }
  })
  return { entries, used }
}

const text = (part: Line[]) => join(part.map(line => line.text))
const START = /^(?:\uE000(\d{1,3})\uE001|\[(\d{1,3})\]|(\d{1,3})(?:[.)]|(?=\s)))\s*/

/** Cuts the lines of a list without numbers into one group for each entry. */
function split(lines: Line[]): Line[][] {
  const starts = lines.map((line, at) => at === 0 || startsEntry(lines, at))
  const out: Line[][] = []
  lines.forEach((line, at) => { if (starts[at] || !out.length) out.push([line]); else out.at(-1)!.push(line) })
  return out
}

/** Follows 1, 2, 3… down the list. A year or page number at the start of a line can't be mistaken for an entry. */
function byNumber(lines: Line[]): Line[][] | null {
  const number = (line: Line) => { const found = line.text.match(START); return found ? Number(found[1] ?? found[2] ?? found[3]) : null }
  const first = lines.findIndex(line => number(line) === 1)
  if (first < 0 || first > 12) return null
  const out: Line[][] = []
  let next = 1
  for (const line of lines.slice(first)) {
    const here = number(line)
    // A few missed numbers shouldn't swallow the rest of the list. A raised number can't be anything else than a label.
    const skipped = here === null ? -1 : here - next
    if (skipped === 0 || (skipped === 1 && looksLikeStart(line.text)) || (skipped > 0 && skipped <= 5 && line.text.startsWith(OPEN))) { out.push([line]); next = here! + 1 }
    else out.at(-1)!.push(line)
  }
  const longest = Math.max(...out.map(part => part.length))
  return (out.length >= 3 || (out.length === 2 && out.every(part => looksLikeSource(text(part))))) && longest <= Math.max(14, lines.length * 0.2) ? out : null
}

/** After the last source, the text can go on without a heading. A gap that's wider than any in the list parts the two, or a line that starts at the margin where all others are set in. */
function cutTail(parts: Line[][]): Line[] {
  const last = parts.at(-1)!, before = parts.slice(0, -1), together = (one: Line, two: Line) => one.page === two.page && one.side === two.side
  const list = [...before.flat(), last[0]], widest = Math.max(0, ...list.slice(1).map((line, at) => (together(list[at], line) ? list[at].y - line.y : 0)))
  const later = before.flatMap(part => part.slice(1)), inset = later.length >= 2 && later.every(line => line.x > line.left + 6)
  const at = last.findIndex((line, at) => at > 0 && (together(last[at - 1], line) ? last[at - 1].y - line.y > Math.max(widest, line.size * 1.3) * 1.15 || (inset && line.x <= line.left + 6) : false))
  return at < 0 ? [] : last.splice(at)
}

const looksLikeStart = (line: string) => /^\W*\d{1,3}\W*\s*[\p{Lu}“"‘']/u.test(line.replace(MARK, '$1 '))

/** Without numbers, an entry starts at the margin while its other lines are set in, or after a wider gap. */
function startsEntry(lines: Line[], at: number): boolean {
  const line = lines[at], last = lines[at - 1]
  const own = lines.filter(one => one.side === line.side && one.page === line.page)
  const inset = own.filter(one => one.x > one.left + 6).length
  if (inset > own.length * 0.25) return line.x <= line.left + 6
  const ended = /[.)>/\d]$/.test(unmark(last.text)) || /https?:\S+$/.test(last.text)
  const author = /^[\p{Lu}“"][\p{L}'’\-]*(?:[ ,&]|$)/u.test(line.text)
  if (line.page === last.page && line.side === last.side) {
    const gaps = own.slice(1).map((one, index) => own[index].y - one.y).filter(gap => gap > 0).sort((one, two) => one - two)
    const usual = gaps[Math.floor(gaps.length / 3)] ?? line.size * 1.2
    if (last.y - line.y > usual * 1.3) return true
    if (gaps.some(gap => gap > usual * 1.3)) return false
  }
  return ended && author && isDated(line.text + ' ' + (lines[at + 1]?.text ?? ''))
}

/** The size of the running text. Some reports have more footnotes than text, so it's the largest size that is used a lot, not the commonest. */
function bodyOf(lines: Line[]): number {
  const letters = new Map<number, number>()
  for (const line of lines) letters.set(Math.round(line.size), (letters.get(Math.round(line.size)) ?? 0) + line.text.length)
  const all = [...letters.values()].reduce((sum, count) => sum + count, 0)
  return Math.max(0, ...[...letters].filter(([, count]) => count > all * 0.2).map(([size]) => size)) || 10
}

/** Small print at the foot of a page that starts with a number. */
function footnotes(lines: Line[]): Line[][] {
  const body = bodyOf(lines)
  const isSmall = (line: Line) => line.size < body - 0.6
  const starts = inOrder(lines.filter(isSmall).map(line => ({ line, number: numberOf(line) })).filter(one => one.number > 0))
  const out: Line[][] = []
  for (const own of Map.groupBy(lines, line => line.page).values()) {
    let part: Line[] | null = null
    for (const line of own) {
      if (starts.has(line)) { part = [line]; out.push(part) }
      else if (part && isSmall(line) && Math.abs(line.size - part[0].size) < 0.6) part.push(line)
      else part = null
    }
  }
  return onlyNotes(out, lines, starts)
}

/** Small print can start with a number and still be no note, such as the rows of a table. */
function onlyNotes(parts: Line[][], lines: Line[], starts: Set<Line>): Line[][] {
  const number = (part: Line[]) => numberOf(part[0])
  // The numbers that stand raised in the text of each page.
  const raised = new Map<number, Set<number>>()
  for (const line of lines) if (!starts.has(line)) for (const [, label] of line.text.matchAll(MARK)) {
    const on = raised.get(line.page) ?? new Set<number>()
    for (const one of numbersIn(label)) on.add(one)
    raised.set(line.page, on)
  }
  const keep = parts.map(part => looksLikeSource(text(part)) || !!raised.get(part[0].page)?.has(number(part)))
  // A note without a year or a link goes on from the note before it, or comes just before the next one, in the same size.
  const follows = (one: Line[] | undefined, two: Line[]) => !!one && number(two) === number(one) + 1 && Math.abs(one[0].size - two[0].size) < 0.6
  let last: Line[] | undefined
  parts.forEach((part, at) => { if (keep[at] ||= follows(last, part)) last = part })
  let next: Line[] | undefined
  for (let at = parts.length - 1; at >= 0; at--) if (keep[at] ||= !!next && follows(parts[at], next)) next = parts[at]
  return parts.filter((_, at) => keep[at])
}

/** "3,5–7" stands for 3, 5, 6 and 7. */
export const numbersIn = (label: string) => label.split(',').flatMap(part => {
  const [from, to = from] = part.split(/[–-]/).map(Number)
  return to >= from && to - from < 50 ? Array.from({ length: to - from + 1 }, (_, at) => from + at) : [from]
}).filter(Boolean)

/** The number a note could start with. "88 participants had their cases closed" is small print in a drawing, not note 88, and "25 February 2020" is a date. */
function numberOf(line: Line): number {
  const start = line.text.match(START)
  if (!start || !/\p{L}/u.test(line.text)) return 0
  const rest = line.text.slice(start[0].length)
  // "18(Suppl" and "1), S39" are one volume, cut by a line break.
  if (/^[,;:.)\]–-]/.test(rest)) return 0
  const inside = !line.text.startsWith(OPEN) && (/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/.test(rest)
    || (/^\p{Ll}/u.test(rest) && !/^(ibid|id|see|above|cf|eg|e\.g|n|van|von|de|der|den|di|da|del|la|le|ten|al|el|www|http|doi)\b/i.test(rest)))
  return inside ? 0 : Number(start[1] ?? start[2] ?? start[3])
}

type Numbered = { line: Line; number: number }

/** Notes count up. A chart can have a count of its own in between, 1, 2, (1, 2, 3,) 3, 4, so several counts are followed at once.
 *  "934–941. doi:…" broken over two lines gives a number that goes on from nothing. */
function inOrder(all: Numbered[]): Set<Line> {
  // The count that was added to last comes first.
  const counts: Numbered[][] = [], place = new Map(all.map((one, at) => [one, at]))
  for (const one of all) {
    const at = counts.findIndex(count => count.at(-1)!.number === one.number - 1)
    counts.unshift([...(at < 0 ? [] : counts.splice(at, 1)[0]), one])
  }
  // A count that doesn't start at 1 lost a note before it. Three in a row are no accident, and fewer have to follow closely.
  const isReal = (count: Numbered[]) => count[0].number === 1 || count.length >= 3 || counts.some(other => {
    const last = other.at(-1)!, gap = count[0].number - last.number
    return gap > 0 && gap <= 5 && place.get(last)! < place.get(count[0])!
  })
  return new Set([...counts.filter(isReal).flat(), ...all.filter(one => one.line.text.startsWith(OPEN))].map(one => one.line))
}
