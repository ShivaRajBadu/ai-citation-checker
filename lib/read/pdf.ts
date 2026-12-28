import { join as path } from 'node:path'
import { getDocument, OPS, type PDFPageProxy, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { CLOSE, join, mark, OPEN, squash, unmark } from '../text.ts'
import { entriesFrom } from './entries.ts'
import { paperOfLines, type Shape } from './paper.ts'
import { type Bit, type Doc, type Line, type Para, ReadProblem, type Table } from './types.ts'

const MOST_PAGES = 400

type Piece = { text: string; x0: number; x1: number; y: number; size: number; space: boolean }
type Cell = { text: string; x0: number; x1: number; links: string[]; bits: Bit[]; /** A number at the start of a line, in larger print than the line. */ larger?: boolean }
type Row = { y: number; size: number; cells: Cell[] }
type Page = { number: number; rows: Row[]; box: number[] }
type Spot = { url: string; x0: number; y0: number; x1: number; y1: number }

export async function readPdf(data: Uint8Array): Promise<Doc> {
  const { lines, tables, pages, title, shapes } = await open(data)
  if (lines.reduce((sum, line) => sum + line.text.length, 0) < 200) {
    throw new ReadProblem('There’s no text in this PDF, only pictures of pages. Run it through text recognition (OCR) first, or upload the Word file.')
  }
  const { entries, used, list, unread } = entriesFrom(lines)
  const body = lines.filter(line => !used.has(line))
  return {
    kind: 'pdf', pages, title: titleOf(title, lines), paras: [...parasOf(body.filter(line => !list.has(line))), ...parasOf(body.filter(line => list.has(line))).map(para => ({ ...para, listed: true }))], entries, unread,
    tables: tables.filter(table => !entries.length || !insideList(table, used)),
    links: body.flatMap(line => line.links.map(url => ({ url, text: unmark(line.text), page: line.page }))),
    paper: paperOfLines(lines, shapes),
  }
}

/** Only the lines, for looking at how a file was read. */
export const linesIn = async (data: Uint8Array) => (await open(data)).lines

async function open(data: Uint8Array) {
  const task = getDocument({ data, useSystemFonts: true, disableFontFace: true, verbosity: VerbosityLevel.ERRORS, cMapUrl: path(process.cwd(), 'node_modules/pdfjs-dist/cmaps/'), cMapPacked: true })
  const pdf = await task.promise.catch((problem: { name?: string }) => {
    throw new ReadProblem(problem?.name === 'PasswordException'
      ? 'This PDF is locked with a password. Save a copy without one and try again.'
      : 'This file can’t be read as a PDF. It may be damaged.')
  })
  try {
    if (pdf.numPages > MOST_PAGES) throw new ReadProblem(`This PDF has ${pdf.numPages} pages. The most it can check is ${MOST_PAGES}.`)
    const lines: Line[] = [], tables: Table[] = [], shapes: Shape[] = []
    const heights: number[] = [], all: Page[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const [content, notes] = await Promise.all([page.getTextContent(), page.getAnnotations().catch(() => [])])
      const spots: Spot[] = notes.filter(note => note.url && Array.isArray(note.rect))
        .map(note => ({ url: note.url as string, x0: note.rect[0], y0: note.rect[1], x1: note.rect[2], y1: note.rect[3] }))
      const rows = rowsOf(content.items.filter((item): item is TextItem => 'str' in item), spots)
      heights[number] = page.view[3] - page.view[1]
      const { width, height, transform } = page.getViewport({ scale: 1 })
      shapes.push({ width, height, turn: transform })
      tables.push(...tablesOf(rows, number))
      all.push({ number, rows, box: page.view })
      page.cleanup()
    }
    const ahead = aheadOf(all)
    for (const page of all) {
      withoutPageNumbers(page, ahead)
      withoutMarginNumbers(page.rows)
      lines.push(...linesOf(page.rows, page.number, page.box[0], page.box[2] - page.box[0]))
    }
    const info = await pdf.getMetadata().catch(() => null)
    const kept = withoutRunningHeads(lines, heights, ahead)
    if (isBroken(kept)) for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number), respace = respacer(await lettersOf(page).catch(() => ''))
      for (const line of kept) if (line.page === number) line.text = respace(line.text)
      page.cleanup()
    }
    return { lines: kept, tables, shapes, pages: pdf.numPages, title: (info?.info as { Title?: string } | undefined)?.Title }
  } finally {
    await task.destroy()
  }
}

/** Uneven letter spacing makes a PDF reader see gaps inside words: "Fed eration". The share of lone letters gives it away. */
function isBroken(lines: Line[]) {
  let all = 0, lone = 0
  for (const line of lines) for (const word of line.text.split(' ')) if (/\p{L}/u.test(word)) { all++; if (/^[b-hj-z]$/i.test(word)) lone++ }
  return lone > all * 0.004
}

/** The letters of a page as they are stored, with the spaces the author typed. "\u0002" stands where the writing position jumps. */
async function lettersOf(page: PDFPageProxy): Promise<string> {
  const { fnArray, argsArray } = await page.getOperatorList()
  let out = ''
  fnArray.forEach((name, at) => {
    if (name === OPS.showText) for (const one of argsArray[at][0] as (number | { unicode?: string })[]) out += typeof one === 'number' ? '' : one.unicode ?? ''
    else if (name === OPS.setTextMatrix || name === OPS.moveText || name === OPS.nextLine || name === OPS.beginText) out += '\u0002'
  })
  return out.normalize('NFKC')
}

/** Gives lines the spaces from the stored letters. Where the position jumped, the reader's own guess stays. */
export function respacer(stored: string): (text: string) => string {
  const marks: { space: boolean; jump: boolean }[] = []
  let flat = '', space = false, jump = false
  // Every piece of "flat" is one UTF-16 unit, so that a place in it is also a place in "marks".
  for (let at = 0; at < stored.length; at++) {
    if (stored[at] === '\u0002') jump = true
    else if (/\s/.test(stored[at])) space = true
    else { flat += stored[at]; marks.push({ space, jump }); space = jump = false }
  }
  return text => {
    const wanted = text.normalize('NFKC'), plain = wanted.replace(/[\s\uE000\uE001]/g, '')
    let next = plain ? flat.indexOf(plain) : -1
    if (next < 0) return text
    let out = '', gap = false
    for (let at = 0; at < wanted.length; at++) {
      const char = wanted[at]
      if (/\s/.test(char)) { gap = true; continue }
      if (char === OPEN || char === CLOSE) { out += (gap && out ? ' ' : '') + char; gap = false; continue }
      const { space, jump } = marks[next++]
      out += (out && (space || (jump && gap)) && !/[ \uE000]$/.test(out) ? ' ' : '') + char
      gap = false
    }
    return out
  }
}

/** Puts the loose pieces of text back into rows, and each row into cells wherever there is a wide gap. */
function rowsOf(items: TextItem[], spots: Spot[]): Row[] {
  const pieces: Piece[] = []
  let space = false
  for (const item of items) {
    const [a, b, c, d, x, y] = item.transform as number[]
    if (!item.str.trim()) { space = true; continue }
    // Text that doesn't run left to right is a watermark or a label in the margin.
    if (Math.abs(b) > Math.abs(a) * 0.2) continue
    pieces.push({ text: item.str, x0: x, x1: x + item.width, y, size: Math.hypot(c, d) || item.height || 10, space })
    space = item.hasEOL
  }
  pieces.sort((one, two) => two.y - one.y || one.x0 - two.x0)
  const groups: Piece[][] = []
  for (const piece of pieces) {
    const group = groups.at(-1)
    if (group && Math.abs(group[0].y - piece.y) <= 0.2 * Math.max(piece.size, group[0].size)) group.push(piece)
    else groups.push([piece])
  }
  // A raised footnote number stands a little above the line it belongs to. At the same height there can be other things:
  // the page number, or the last line of the next column. So each number goes to the words it touches.
  const margin = Math.min(...pieces.map(piece => piece.x0)), isCount = (piece: Piece) => /^[\s\d,–-]{1,9}$/.test(piece.text)
  for (let at = groups.length - 2; at >= 0; at--) {
    const group = groups[at], below = groups[at + 1], size = Math.max(...below.map(piece => piece.size)), up = (piece: Piece) => piece.y - below[0].y
    // At the margin, the number of a note can be set further away from its text.
    const near = (piece: Piece, line: Piece[]) => line.some(one => piece.x1 > one.x0 - size * (piece.x0 < margin + size ? 6 : 2) && piece.x0 < one.x1 + size * 2)
    const words = group.filter(piece => !isCount(piece)), from = Math.min(...below.map(one => one.x0)) - size * 2, to = Math.max(...below.map(one => one.x1)) + size * 2
    const down = up(group[0]) <= size * (words.length ? 0.3 : 0.62) && group.every(piece => piece.x1 > from && piece.x0 < to) ? group
      : group.filter(piece => isCount(piece) && up(piece) <= size * 0.62 && near(piece, below) && !near(piece, words))
    below.push(...down)
    if (down.length === group.length) groups.splice(at, 1); else if (down.length) groups[at] = group.filter(piece => !down.includes(piece))
  }
  return groups.map(group => rowOf(group, spots))
}

function rowOf(group: Piece[], spots: Spot[]): Row {
  group.sort((one, two) => one.x0 - two.x0)
  const size = usual(group.map(piece => [piece.size, piece.text.length]))
  const y = usual(group.filter(piece => Math.abs(piece.size - size) < 0.6).map(piece => [piece.y, piece.text.length]))
  const cells: Cell[] = []
  for (const [at, piece] of group.entries()) {
    const cell = cells.at(-1), next = group[at + 1]
    const gap = cell ? piece.x0 - cell.x1 : 0
    // A raised number is never set larger than its line, and it touches the words before or after it. Otherwise it's the page number.
    const number = /^\s*\d{1,3}(\s*[,–-]\s*\d{1,3})*\s*,?\s*$/.test(piece.text), larger = number && piece.size > size * 1.1
    const raised = number && !larger && piece.y - y > size * 0.12 && (!cell || gap <= size * 1.2 || (!!next && next.x0 - piece.x1 <= size * 6))
    const text = raised ? mark(piece.text.replace(/\s|,\s*$/g, '')) : piece.text
    const links = spots.filter(spot => spot.y0 - 2 <= y + size * 0.4 && spot.y1 + 2 >= y + size * 0.2 && spot.x0 < piece.x1 && spot.x1 > piece.x0).map(spot => spot.url)
    const bit: Bit = { from: piece.x0, to: piece.x1, letters: raised ? 0 : squash(piece.text).length, ...(links.length ? { links } : {}) }
    if (!cell || cell.larger || gap > size * 1.8) cells.push({ text, x0: piece.x0, x1: piece.x1, links, bits: [bit], larger: !cell && larger })
    else {
      const space = gap > size * 0.14 || (piece.space && gap > -size * 0.1) || /\s$/.test(cell.text) || /^\s/.test(text)
      cell.text = cell.text.trimEnd() + (space ? ' ' : '') + text.trimStart()
      cell.x1 = Math.max(cell.x1, piece.x1)
      cell.links.push(...links)
      cell.bits.push(bit)
    }
  }
  for (const cell of cells) { cell.text = cell.text.replace(/\s+/g, ' ').trim(); cell.links = [...new Set(cell.links)] }
  return { y, size, cells: cells.filter(cell => cell.text) }
}

/** The size or height most of the letters have. */
function usual(values: [number, number][]) {
  const sums = new Map<number, number>()
  for (const [value, weight] of values) sums.set(Math.round(value * 10) / 10, (sums.get(Math.round(value * 10) / 10) ?? 0) + weight)
  return [...sums].sort((one, two) => two[1] - one[1])[0]?.[0] ?? 0
}

/** Reads the rows in the order a person would: down the left column first when the page has two. */
function linesOf(rows: Row[], page: number, from: number, width: number): Line[] {
  const cells = rows.flatMap(row => row.cells)
  const middle = gutter(cells, from, width)
  const line = (row: Row, cells: Cell[], side: Line['side']): Line => ({
    text: cells.map(cell => cell.text).join(' '), page, x: cells[0].x0, y: row.y, size: row.size, left: 0, side,
    links: [...new Set(cells.flatMap(cell => cell.links))], bits: cells.flatMap(cell => cell.bits),
  })
  const lines: Line[] = []
  if (middle === null) lines.push(...rows.filter(row => row.cells.length).map(row => line(row, row.cells, 'full')))
  else {
    let left: Line[] = [], right: Line[] = []
    const flush = () => { lines.push(...left, ...right); left = []; right = [] }
    for (const row of rows) {
      if (row.cells.some(cell => cell.x0 < middle - 4 && cell.x1 > middle + 4)) { flush(); lines.push(line(row, row.cells, 'full')); continue }
      const one = row.cells.filter(cell => cell.x1 <= middle + 4), two = row.cells.filter(cell => cell.x1 > middle + 4)
      if (one.length) left.push(line(row, one, 'left'))
      if (two.length) right.push(line(row, two, 'right'))
    }
    flush()
  }
  for (const side of ['full', 'left', 'right'] as const) {
    const own = lines.filter(one => one.side === side)
    const left = Math.min(...own.map(one => one.x))
    for (const one of own) one.left = left
  }
  return lines
}

/** Where the empty strip between two columns of text is, or null when there is only one column. */
function gutter(cells: Cell[], from: number, width: number): number | null {
  let best: number | null = null, fewest = Infinity
  for (let x = from + width * 0.35; x <= from + width * 0.65; x += 3) {
    const across = cells.filter(cell => cell.x0 < x - 2 && cell.x1 > x + 2).length
    if (across < fewest) { fewest = across; best = x }
  }
  if (best === null || fewest > cells.length * 0.12) return null
  const middle = best
  const left = cells.filter(cell => cell.x1 <= middle + 2), right = cells.filter(cell => cell.x0 >= middle - 2)
  const long = (side: Cell[]) => side.length >= 10 && side.filter(cell => cell.text.length > 24).length > side.length * 0.55
  return long(left) && long(right) ? middle : null
}

const isNumber = (cell?: Cell) => !!cell && /^\d{1,4}$/.test(cell.text)
/** The rows at the top and at the foot of a page, where page numbers stand, with the outermost first. */
function outer({ rows, box: [, from, , to] }: Page) {
  const inside = (row: Row) => Math.min(row.y - from, to - row.y)
  return rows.filter(row => row.cells.length && inside(row) <= (to - from) * 0.12).sort((one, two) => inside(one) - inside(two))
}

/** How far the printed page numbers are ahead of the count. They rise by one with every page, and the numbers of notes don't. */
function aheadOf(pages: Page[]): number | null {
  const counts = new Map<number, number>()
  for (const page of pages) {
    const found = outer(page).flatMap(row => [row.cells[0], row.cells.at(-1)!]).filter(isNumber).map(cell => Number(cell.text) - page.number)
    for (const one of new Set(found)) counts.set(one, (counts.get(one) ?? 0) + 1)
  }
  const [best] = [...counts].sort((one, two) => two[1] - one[1])
  return best && best[1] >= Math.max(3, pages.length * 0.3) ? best[0] : null
}

/** A page number can stand on the same height as the last footnote. */
function withoutPageNumbers(page: Page, ahead: number | null) {
  const rows = outer(page), own = ahead === null ? null : page.number + ahead
  let seen = rows.some(row => row.cells.length === 1 && Number(row.cells[0].text) === own)
  for (const row of rows) if (row.cells.length > 1 && isNumber(row.cells.at(-1))) seen = Number(row.cells.pop()!.text) === own || seen
  // On the left it can also be the number of a note that stands apart from its text, even on the page with the same number.
  for (const row of rows) if (row.cells.length > 1 && isNumber(row.cells[0]) && (row.cells[0].larger || (!seen && Number(row.cells[0].text) === own))) { row.cells.shift(); seen = true }
}

/** A table of sources may have number columns beside the text. When the sources carry their own numbers, those columns only get in the way. */
function withoutMarginNumbers(rows: Row[]) {
  const long = rows.flatMap(row => row.cells.filter(cell => cell.text.length > 24))
  const edge = usual(long.map(cell => [Math.round(cell.x0), 1]))
  if (long.filter(cell => Math.abs(cell.x0 - edge) < 4 && cell.text.startsWith(OPEN)).length < 3) return
  for (const row of rows) row.cells = row.cells.filter(cell => cell.x1 > edge - 6 || !/^[\d\s.,–-]+$/.test(cell.text))
}

/** Page numbers and the title repeated on every page would otherwise end up in the middle of a sentence. */
function withoutRunningHeads(lines: Line[], heights: number[], ahead: number | null): Line[] {
  const edge = (line: Line) => line.y < heights[line.page] * 0.09 || line.y > heights[line.page] * 0.91
  const key = (line: Line) => squash(line.text.replace(/\d+/g, ''))
  const seen = new Map<string, Set<number>>()
  for (const line of lines) if (edge(line)) seen.set(key(line), (seen.get(key(line)) ?? new Set()).add(line.page))
  const pages = new Set(lines.map(line => line.page)).size
  // "12 Ibid." can stand at the foot of many pages too. It starts with the number of a note, and a heading with that of its page.
  const isNote = (line: Line) => line.text.startsWith(OPEN) || (ahead !== null && /^\d{1,3}\s/.test(line.text) && parseInt(line.text) !== line.page + ahead)
  // The last line of a note can hold nothing but figures, such as "2020) 18–21.", and isn't a page number.
  const isPage = (line: Line) => /^\W*(page\s*)?[\divxl]+\s*((\/|\||of)\s*\d+)?\W*$/i.test(line.text)
  return lines.filter(line => !edge(line) || !(isPage(line) || (!isNote(line) && !!key(line) && seen.get(key(line))!.size >= Math.max(3, pages * 0.3))))
}

function parasOf(lines: Line[]): Para[] {
  const paras: Para[] = []
  let part: Line[] = []
  const flush = () => { if (part.length) paras.push({ text: join(part.map(line => line.text)), page: part[0].page }); part = [] }
  for (const line of lines) {
    const last = part.at(-1)
    if (last && (line.side !== last.side && line.page === last.page && /[.!?:”"]$/.test(unmark(last.text))
      || Math.abs(line.size - last.size) > 1.2
      || (line.page === last.page && last.y - line.y > last.size * 1.9)
      || (line.page !== last.page && /[.!?:]$/.test(unmark(last.text))))) flush()
    part.push(line)
  }
  flush()
  return paras
}

/** Rows that follow one another and have figures in the same places. */
function tablesOf(rows: Row[], page: number): Table[] {
  const tables: Table[] = []
  let part: Row[] = []
  const figures = (row: Row) => row.cells.filter(cell => isFigure(cell.text)).length
  const flush = () => {
    if (part.filter(row => figures(row)).length >= 3) tables.push(grid(part, page))
    part = []
  }
  for (const row of rows) {
    const last = part.at(-1)
    if (last && last.y - row.y > Math.max(last.size, row.size) * 3.2) flush()
    if (row.cells.length >= 2) part.push(row)
    else if (part.length && row.cells[0]?.text.length > 60) flush()
  }
  flush()
  return tables
}

export const isFigure = (text: string) =>
  /^\(?[-–−+]?\s*(?:[$€£¥₹]|[A-Z]{1,3}\$)?\s*\(?\d[\d,. ]*\)?\s*(%|m|bn|k|million|billion)?\)?\s*[*†‡]?$/i.test(text.replace(/\uE000[^\uE001]*\uE001/g, '').trim())

/** Lines the cells of a table up under one another by where they stand on the page. */
function grid(rows: Row[], page: number): Table {
  const edges: { at: number; count: number }[] = []
  for (const row of rows) for (const cell of row.cells.slice(1)) {
    const middle = (cell.x0 + cell.x1) / 2
    const near = edges.find(edge => Math.abs(edge.at - middle) < 18 || (cell.x0 <= edge.at && cell.x1 >= edge.at))
    if (near) { near.at = (near.at * near.count + middle) / (near.count + 1); near.count++ } else edges.push({ at: middle, count: 1 })
  }
  edges.sort((one, two) => one.at - two.at)
  return {
    page, rows: rows.map(row => {
      const out = [unmark(row.cells[0].text), ...edges.map(() => '')]
      for (const cell of row.cells.slice(1)) {
        const middle = (cell.x0 + cell.x1) / 2
        let best = 0
        edges.forEach((edge, at) => { if (Math.abs(edge.at - middle) < Math.abs(edges[best].at - middle)) best = at })
        out[best + 1] = (out[best + 1] + ' ' + unmark(cell.text)).trim()
      }
      return out
    }),
  }
}

function insideList(table: Table, used: Set<Line>) {
  const list = new Set([...used].filter(line => line.page === table.page).map(line => squash(line.text)))
  return table.rows.filter(row => list.has(squash(row.join(' ')))).length > table.rows.length / 2
}

function titleOf(given: string | undefined, lines: Line[]): string {
  const first = lines.filter(line => line.page <= 2 && !/^(table of )?contents$/i.test(line.text.trim()))
  const biggest = Math.max(...first.map(line => line.size))
  const start = first.findIndex(line => line.size > biggest - 0.5)
  const parts: string[] = []
  for (const line of first.slice(start, start + 4)) { if (line.size > biggest - 0.5) parts.push(line.text); else break }
  const found = unmark(parts.join(' ')).slice(0, 160)
  const clean = given?.replace(/^Microsoft Word - |\.(docx?|pdf|indd)$/gi, '').trim()
  return clean && clean.length > 6 && !/^untitled/i.test(clean) ? clean.slice(0, 160) : found
}
