import mammoth from 'mammoth'
import { type HTMLElement, parse } from 'node-html-parser'
import { mark, unmark } from '../text.ts'
import { endsList, isListHeading, looksLikeSource } from './entries.ts'
import { paperOfBlocks } from './paper.ts'
import { type Block, type Doc, type Entry, ReadProblem } from './types.ts'

const MOST_UNPACKED = 300 * 1024 * 1024

export async function readDocx(data: Uint8Array): Promise<Doc> {
  const buffer = Buffer.from(data)
  if (unpackedSize(buffer) > MOST_UNPACKED) throw new ReadProblem('This Word file unpacks to more than it can handle. Remove some of the pictures and try again.')
  const { value } = await mammoth.convertToHtml({ buffer }, {
    externalFileAccess: false, convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
  }).catch(() => { throw new ReadProblem('This file can’t be read as a Word document. Save it again as .docx and try once more.') })
  return fromHtml(value)
}

export function fromHtml(html: string): Doc {
  const root = parse(html)
  const doc: Doc = { kind: 'docx', title: '', paras: [], entries: [], tables: [], links: [] }
  const list: Entry[] = [], notes: Entry[] = [], blocks: Block[] = []
  let under: string | undefined, level = 0, inList = 0

  // Word counts notes by an id of its own, which often starts at 2. A reader sees them numbered in the order they come.
  const labels = new Map<string, string>(), count: Record<string, number> = {}
  for (const item of root.querySelectorAll('li[id^="footnote-"], li[id^="endnote-"]')) {
    for (const back of item.querySelectorAll('a[href^="#footnote-ref"], a[href^="#endnote-ref"]')) back.remove()
    const [kind] = item.id.split('-'), label = kind + (count[kind] = (count[kind] ?? 0) + 1)
    labels.set('#' + item.id, label)
    notes.push({ label, text: textOf(item), links: linksOf(item) })
    item.remove()
  }
  for (const link of root.querySelectorAll('a[href^="#footnote-"], a[href^="#endnote-"]')) {
    const label = labels.get(link.getAttribute('href')!)
    if (label) link.textContent = mark(label)
  }

  // A number shows that something is a source, also without a year or a link, as long as it goes on from the one before.
  const goesOn = (label?: string) => !!label && Number(label) === Number(list.at(-1)?.label ?? 0) + 1
  const block = (node: HTMLElement, order?: number, counts = false) => {
    const tag = node.rawTagName?.toLowerCase() ?? ''
    if (/^h[1-6]$/.test(tag) || (tag === 'p' && (isListHeading(textOf(node)) || (inList && endsList(textOf(node)))))) {
      const text = textOf(node)
      if (!text) return
      level = /^h/.test(tag) ? Number(tag[1]) : level || 1
      under = text
      blocks.push({ tag: 'h', level, text })
      if (tag === 'h1') doc.title ||= text
      if (isListHeading(text)) { inList = level; list.length = 0 } else if (inList && (level <= inList || endsList(text))) inList = 0
      return
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = elements(node), sources = inList && items.filter(item => looksLikeSource(textOf(item))).length >= items.length * 0.5
      items.forEach((item, at) => block(item, tag === 'ol' ? at + 1 : undefined, tag === 'ol' && !!sources))
      return
    }
    if (tag === 'table') {
      const rows = node.querySelectorAll('tr').map(row => elements(row).map(textOf))
      if (rows.length > 1) doc.tables.push({ rows, under })
      for (const cells of rows) if (cells.some(Boolean)) blocks.push({ tag: 'row', text: cells.filter(Boolean).join(' '), cells })
      if (!inList) return
      for (const row of node.querySelectorAll('tr')) {
        const cells = elements(row).map(textOf).filter(Boolean), label = cells.length > 1 ? cells[0].match(/^\[?(\d{1,3})[\].)]*$/)?.[1] : undefined
        const text = cells.slice(label ? 1 : 0).join(' ')
        if (looksLikeSource(text) || goesOn(label)) list.push({ label, text, under, links: linksOf(row) })
      }
      return
    }
    const text = rawOf(node)
    if (!unmark(text)) return
    blocks.push({ tag: tag === 'li' ? 'li' : 'p', text, label: order ? String(order) : undefined })
    if (inList) {
      const label = unmark(text).match(/^\[?(\d{1,3})[\].)]\s+/)
      const clean = label ? unmark(text).slice(label[0].length) : unmark(text)
      if (looksLikeSource(clean) || counts || goesOn(label?.[1])) list.push({ label: label?.[1] ?? (order ? String(order) : undefined), text: clean, under, links: linksOf(node) })
      return
    }
    doc.title ||= unmark(text).slice(0, 160)
    doc.paras.push({ text, under })
    for (const link of node.querySelectorAll('a')) {
      const url = link.getAttribute('href') ?? ''
      if (/^https?:/i.test(url)) doc.links.push({ url, text: textOf(link), under })
    }
  }
  for (const node of elements(root)) block(node)
  doc.entries = [...list, ...notes.filter(note => note.text)]
  for (const note of notes) if (note.text) blocks.push({ tag: 'note', text: note.text, label: note.label?.replace(/^\D+/, '') })
  doc.paper = paperOfBlocks(blocks)
  if (!doc.paras.length && !doc.entries.length) throw new ReadProblem('There’s no text in this Word file.')
  return doc
}

const elements = (node: HTMLElement) => node.childNodes.filter((child): child is HTMLElement => child.nodeType === 1)
const linksOf = (node: HTMLElement) =>
  [...new Set(node.querySelectorAll('a').map(link => link.getAttribute('href') ?? '').filter(url => /^https?:/i.test(url)))]

/** The text with footnote numbers kept as marks. */
function rawOf(node: HTMLElement) {
  for (const raised of node.querySelectorAll('sup')) {
    const number = raised.text.trim()
    if (/^\d{1,3}([,–-]\s*\d{1,3})*$/.test(number)) raised.textContent = mark(number)
  }
  for (const line of node.querySelectorAll('br')) line.replaceWith(' ')
  return node.text.replace(/\s+/g, ' ').trim()
}

const textOf = (node: HTMLElement) => unmark(rawOf(node))

/** A Word file is a zip. Its directory says how big everything in it is once unpacked. */
function unpackedSize(file: Buffer): number {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0 || end + 20 > file.length) return 0
  let at = file.readUInt32LE(end + 16), total = 0
  for (let left = file.readUInt16LE(end + 10); left > 0 && at + 46 <= file.length && file.readUInt32LE(at) === 0x02014b50; left--) {
    total += file.readUInt32LE(at + 24)
    at += 46 + file.readUInt16LE(at + 28) + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32)
  }
  return total
}
