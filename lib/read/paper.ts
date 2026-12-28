import { squash, unmark } from '../text.ts'
import type { Block, Line, Paper, Strip } from './types.ts'

/** A page as it looks: its size in points, and how a place in the file becomes a place on the page. */
export type Shape = { width: number; height: number; turn: number[] }

const round = (value: number) => Math.round(value * 1e4) / 1e4

/** Keeps where every line of a PDF stands. */
export function paperOfLines(lines: Line[], shapes: Shape[]): Paper {
  return {
    kind: 'pdf', pages: shapes.map(shape => [Math.round(shape.width), Math.round(shape.height)]),
    lines: lines.map((line): Strip => {
      const { width, height, turn } = shapes[line.page - 1], from = (x: number) => round((turn[0] * x + turn[2] * line.y + turn[4]) / width)
      const note = line.text.match(/^\uE000(\d{1,3})\uE001/)?.[1]
      const links = line.bits.flatMap(bit => (bit.links ?? []).map((url): [string, number, number] => [url, from(bit.from), from(bit.to)]))
      return {
        page: line.page, y: round((turn[1] * line.x + turn[3] * line.y + turn[5]) / height), high: round(line.size / height), flat: squash(unmark(line.text)),
        bits: line.bits.map(bit => [from(bit.from), from(bit.to), bit.letters]), ...(note ? { note } : {}), ...(links.length ? { links } : {}),
      }
    }),
  }
}

const WIDE = 612, HIGH = 792, MARGIN = 78, FOOT = 720, LETTER = 5.3
/** How large each kind of block is set: its size, its indent and the room above it. */
const setting = (block: Block) => block.tag === 'h' ? { size: Math.max(12, 21 - (block.level ?? 1) * 2.5), indent: 0, above: 14 }
  : block.tag === 'note' ? { size: 8.5, indent: 14, above: 3 } : block.tag === 'li' ? { size: 11, indent: 18, above: 4 } : block.tag === 'row' ? { size: 9.5, indent: 0, above: 3 } : { size: 11, indent: 0, above: 8 }

/** Sets the text of a Word file on pages of its own, so that it can be looked through like a PDF. Word's own page breaks aren't in the file. */
export function paperOfBlocks(blocks: Block[]): Paper {
  const lines: Strip[] = [], out: (Block & { page: number })[] = []
  let page = 1, y = MARGIN
  blocks.forEach((block, at) => {
    const { size, indent, above } = setting(block), most = Math.floor((WIDE - 2 * MARGIN - indent) / (LETTER * size / 11))
    const rows: string[] = []
    for (const word of unmark(block.text).split(' ')) {
      if (rows.length && rows.at(-1)!.length + word.length < most) rows[rows.length - 1] += ' ' + word
      else rows.push(word)
    }
    const tall = rows.length * size * 1.35
    if (y > MARGIN && y + above + Math.min(tall, FOOT * 0.6) > FOOT) { page++; y = MARGIN }
    out.push({ ...block, page })
    y += above
    let before = 0
    for (const row of rows) {
      if (y + size > HIGH - 30) { page++; y = MARGIN }
      y += size * 1.35
      const flat = squash(row), from = (MARGIN + indent) / WIDE
      lines.push({ page, y: round(y / HIGH), high: round(size / HIGH), flat, bits: [[round(from), round(from + Math.min(row.length, most) * LETTER * size / 11 / WIDE), flat.length]], block: at, before, ...(block.tag === 'note' && !before && block.label ? { note: block.label } : {}) })
      before += flat.length
    }
  })
  return { kind: 'docx', pages: Array.from({ length: page }, () => [WIDE, HIGH]), lines, blocks: out }
}

/** The lines of every page as one small drawing, 100 wide. */
export function outlines(paper: Paper): string[] {
  const out = paper.pages.map(() => ''), short = (value: number) => String(Math.round(value * 10) / 10)
  for (const line of paper.lines) {
    const [width, height] = paper.pages[line.page - 1], tall = height / width * 100
    const from = Math.min(...line.bits.map(bit => bit[0])) * 100, to = Math.max(...line.bits.map(bit => bit[1])) * 100, high = Math.max(0.5, line.high * tall * 0.5)
    if (to > from) out[line.page - 1] += `M${short(from)} ${short(line.y * tall - high)}h${short(to - from)}v${short(high)}h${short(from - to)}z`
  }
  return out
}
