import type { Paper, Strip } from './read/types.ts'
import { squash, unmark } from './text.ts'
import type { Finding, Spot, Words } from './types.ts'

type Part = [line: number, from: number, to: number]
type Trail = { parts: Part[]; covered: number }

/** Finds where the words of a finding stand in the report, so they can be marked there. */
export function placer(paper: Paper): (finding: Finding) => Finding {
  const { lines } = paper, starts: number[] = [], firsts: number[] = []
  let flat = ''
  lines.forEach((line, at) => { starts.push(flat.length); flat += line.flat; while (firsts.length < line.page) firsts.push(at) })
  const startOf = (page: number) => (page > firsts.length ? flat.length : starts[firsts[Math.max(0, page - 1)]] ?? flat.length)
  const lineAt = (place: number) => {
    let low = 0, high = starts.length - 1
    while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= place) low = middle; else high = middle - 1 }
    return low
  }

  /** Follows the words from one line to the next. A few lines in between can belong to something else, such as the heading of a new page. */
  function follow(wanted: string, place: number): Trail {
    const parts: Part[] = []
    let at = lineAt(place), from = place - starts[at], done = 0, strange = 0
    for (; done < wanted.length && at < lines.length && strange < 8; at++, from = 0) {
      const own = lines[at].flat, most = Math.min(own.length - from, wanted.length - done)
      let same = 0
      while (same < most && own[from + same] === wanted[done + same]) same++
      if (same > 0 && (same === most || (!parts.length && same >= 12))) { parts.push([at, from, from + same]); done += same; strange = 0; if (same < most) break } else if (own) strange++
    }
    return { parts, covered: done }
  }

  /** Looks from the start of a page, or from a line on it. */
  function seek(text: string, page?: number, start?: number): Part[] {
    const wanted = squash(unmark(text))
    if (wanted.length < 5) return []
    // The words of a source can start on one page and end on the next. Where the page is wrong or unknown, the whole report counts.
    for (const [from, to] of page ? [[start ?? startOf(page), startOf(page + 2)], [0, flat.length]] : [[0, flat.length]]) {
      const whole = flat.indexOf(wanted, from)
      if (whole >= 0 && whole < to) return follow(wanted, whole).parts
      const head = wanted.slice(0, 16)
      let best: Trail = { parts: [], covered: 0 }
      for (let place = flat.indexOf(head, from); place >= 0 && place < to; place = flat.indexOf(head, place + 1)) {
        const next = follow(wanted, place)
        if (next.covered > best.covered) best = next
      }
      if (best.covered >= Math.min(24, wanted.length)) return best.parts
    }
    return []
  }

  /** "Total, 2026: 2,365": the row that starts with the name and has the figure. */
  function total({ text, page }: Finding): Part[] {
    const cut = text.lastIndexOf(': '), figure = squash(text.slice(cut + 2)), name = squash(text.slice(0, cut))
    for (let at = page ? firsts[page - 1] ?? 0 : 0; at < lines.length && (!page || lines[at].page === page); at++) {
      const own = lines[at].flat, start = own.match(/^\P{N}+/u)?.[0]
      const place = start && name.startsWith(start) ? own.lastIndexOf(figure) : -1
      if (place >= start!?.length) return [[at, place, place + figure.length]]
    }
    return []
  }

  const spots = (parts: Part[]) => parts.map(([at, from, to]) => boxOf(lines[at], from, to))
  /** The address of a link needn't be printed anywhere. Then the words it lies on count. */
  function link({ text, page }: Finding): Spot[] {
    const own = lines.find(line => (!page || line.page === page) && line.links?.some(([url]) => url === text)), on = own?.links!.filter(([url]) => url === text)
    if (!own || !on) return spots(seek(text, page))
    const from = Math.min(...on.map(one => one[1])), to = Math.max(...on.map(one => one[2]))
    return [[own.page, from, round(own.y - own.high * 0.82), round(to - from), round(own.high * 1.06)]]
  }

  const placeOf = (parts: Part[]): { at?: Spot[]; words?: Words } => (parts.length ? { at: spots(parts), words: paper.blocks && wordsOf(parts, paper) } : {})
  /** Two notes on one page can have the same words, and "Ibid." is on many pages. So the line with the number of the note comes first. */
  function note(text: string, label = '', page?: number): Part[] {
    const number = label.replace(/^\D+/, ''), wanted = squash(unmark(text)), head = wanted.slice(0, 12)
    let beside: number | undefined
    for (let at = page ? firsts[page - 1] ?? lines.length : 0; number && at < lines.length && (!page || lines[at].page === page); at++) {
      const raised = lines[at].note === number, first = starts[at] + (raised ? 0 : number.length)
      if (raised) beside ??= starts[at]
      if ((raised || lines[at].flat.startsWith(number)) && flat.startsWith(head, first)) {
        const { parts, covered } = follow(wanted, first)
        if (covered >= head.length) return parts
      }
    }
    // Of several sources in one note, only the first one stands beside the number.
    return wanted.length < 12 ? [] : seek(text, page, beside)
  }

  return finding => {
    const { kind, text, page, evidence } = finding
    // Every place that names the source, in the order of the pages. The first one stands for it.
    const [first, ...also] = (finding.also ?? []).map(one => ({ label: one.label, parts: note(one.text ?? '', one.label, one.page) })).filter(one => one.parts.length)
      .sort((one, two) => one.parts[0][0] - two.parts[0][0] || one.parts[0][1] - two.parts[0][1]).filter((one, at, all) => one.parts[0][0] !== all[at - 1]?.parts[0][0] || one.parts[0][1] !== all[at - 1].parts[0][1])
    let parts = first?.parts ?? []
    if (kind === 'total') parts = total(finding)
    if (kind === 'trace') parts = seek(evidence[0]?.quote?.split('  ')[0] ?? '', page)
    if (kind !== 'link' && !parts.length && !finding.ours) parts = seek(text, page)
    const on = kind === 'link' ? link(finding) : []
    return {
      ...finding, ...(on.length ? { at: on } : placeOf(parts)), also: also.length ? also.map(one => ({ label: one.label, ...placeOf(one.parts) })) : undefined,
      // Notes and quotes that are named together are each in a place of their own.
      evidence: evidence.map(item => {
        const own = item.quote && item.say.match(/^(?:In the report|(?:Source|Note) \d*(?:, page (\d+))?|Page (\d+)):$/)
        return own ? { ...item, ...placeOf(seek(item.quote!, Number(own[1] ?? own[2]) || undefined)) } : item
      }),
    }
  }
}

const round = (value: number) => Math.round(value * 1e4) / 1e4

/** The part of a line from one letter to another. Between the start and the end of a piece, letters are taken to be equally wide. */
function boxOf(line: Strip, from: number, to: number): Spot {
  // The number in front of a source belongs to it.
  const start = /^\d{0,4}$/.test(line.flat.slice(0, from)) ? 0 : from
  let left = start === 0 ? line.bits[0]?.[0] ?? 0 : Infinity, right = 0, seen = 0
  for (const [x0, x1, letters] of line.bits) {
    if (letters && seen + letters > start && seen < to) {
      left = Math.min(left, x0 + (x1 - x0) * Math.max(0, start - seen) / letters)
      right = Math.max(right, x0 + (x1 - x0) * Math.min(1, (to - seen) / letters))
    }
    seen += letters
  }
  return [line.page, round(left), round(line.y - line.high * 0.82), round(Math.max(0.004, right - left)), round(line.high * 1.06)]
}

/** In a Word file, the same places as letters of a block, for marking the words themselves. */
function wordsOf(parts: Part[], paper: Paper): Words {
  const spans = new Map<number, [number, number]>()
  for (const [at, from, to] of parts) {
    const { block, before = 0 } = paper.lines[at]
    if (block === undefined) continue
    const span = spans.get(block)
    spans.set(block, [Math.min(span?.[0] ?? Infinity, before + from), Math.max(span?.[1] ?? 0, before + to)])
  }
  return [...spans].map(([block, [from, to]]) => {
    const { text } = paper.blocks![block]
    let seen = 0, first = -1, last = text.length
    for (let at = 0; at < text.length; at++) {
      // A raised number between two private characters isn't part of the words.
      if (text[at] === '\uE000') { at = text.indexOf('\uE001', at); if (at < 0) break; continue }
      const letters = squash(text[at]).length
      if (first < 0 && letters && seen + letters > from) first = at
      seen += letters
      if (seen >= to) { last = at + 1; break }
    }
    // The full stop and the quotation marks around the words belong to them.
    while (/[“"‘([]/.test(text[first - 1] ?? '')) first--
    while (/[.,;:!?)\]”"’%]/.test(text[last] ?? '')) last++
    return [block, Math.max(0, first), last]
  })
}
