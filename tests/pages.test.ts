import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Finding } from '../lib/types.ts'
import { column, pdfOf } from './pdf.ts'

const folder = mkdtempSync(join(tmpdir(), 'citation-checker-pages-'))
process.env.DATA_DIR = folder
after(() => rmSync(folder, { recursive: true, force: true }))
const { drawPage, letGo } = await import('../lib/draw.ts')
const { compareWords } = await import('../lib/compare.ts')
const { placer } = await import('../lib/places.ts')
const { fromHtml } = await import('../lib/read/docx.ts')
const { read } = await import('../lib/read/index.ts')
const { outlines } = await import('../lib/read/paper.ts')
const store = await import('../lib/store.ts')
const { nameOf, placesOf } = await import('../lib/words.ts')

const filler = 'The programme was reviewed twice during the year and changed after each review.'
const finding = (more: Partial<Finding>): Finding => ({ id: '1', kind: 'source', text: '', status: 'found', say: '', evidence: [], ...more })
/** A4 in points, from the bottom left, as a part of the page from the top left. */
const near = (one: number, two: number, off = 0.012) => Math.abs(one - two) < off

test('a source is marked on the lines where it stands, from one line to the next', async () => {
  const doc = await read(pdfOf([
    [{ x: 60, y: 760, text: 'Review of the Programme', size: 22 }, ...column(Array(12).fill(filler), 60, 700)],
    [{ x: 60, y: 760, text: 'References', size: 16 }, ...column(['1. Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', '2. Commonwealth Ombudsman. Annual Report and Review of Decisions, with', '2017 figures for every state. Canberra; 2018.', '3. Citron DK. Technological due process. 2008;85(6):1249-1313.'], 60, 720)],
  ]))
  const { at } = placer(doc.paper!)(finding({ text: doc.entries[1].text, page: 2, label: '2' }))
  assert.equal(at?.length, 2)
  assert.deepEqual(at!.map(spot => spot[0]), [2, 2])
  assert.ok(near(at![0][1], 60 / 595), 'it starts at the margin, with its number')
  assert.ok(near(at![0][2] + at![0][4], 1 - 707 / 842, 0.02) && at![1][2] > at![0][2], 'on the second and the third line')
  assert.equal(outlines(doc.paper!).length, 2)
})

test('notes with the same words on one page are marked one by one, and “Ibid.” only beside its number', async () => {
  const note = (number: number, y: number, text: string) => [{ x: 60, y: y + 2, text: String(number), size: 5 }, { x: 66, y, text, size: 7 }]
  const doc = await read(pdfOf([[...column(Array(16).fill(filler), 60, 740), ...note(1, 120, 'Cigna. Loneliness and the Workplace (2020) 12.'), ...note(2, 108, 'Cigna. Loneliness and the Workplace (2020) 12.'), ...note(3, 96, 'Ibid.'), ...note(4, 84, 'Tyler TR. Why People Obey the Law (Princeton, 2006).')]]))
  const cigna = 'Cigna. Loneliness and the Workplace (2020) 12.'
  const placed = placer(doc.paper!)(finding({ text: cigna, page: 1, label: '1, 2, 3', also: [{ label: '1', page: 1, text: cigna }, { label: '2', page: 1, text: cigna }, { label: '3', page: 1, text: 'Ibid.' }] }))
  const places = placesOf(placed)
  assert.deepEqual(places.map(place => place.tag), ['1', '2', '3'])
  assert.ok(places[0].at[0][2] < places[1].at[0][2] && places[1].at[0][2] < places[2].at[0][2], 'each on its own line')
})

test('a wrong total and a link are marked, and what the checker says itself isn’t looked for', async () => {
  const row = (y: number, cells: string[]) => cells.map((text, at) => ({ x: [60, 300, 420][at], y, text }))
  const doc = await read(pdfOf([[...column(Array(6).fill(filler), 60, 760), ...row(600, ['Office', '2025', '2026']), ...row(585, ['Kathmandu', '1,200', '1,310']), ...row(570, ['Pokhara', '800', '790']), ...row(555, ['Total', '2,000', '2,365']), { x: 60, y: 400, text: 'Read the whole plan here before the meeting.' }]], [{ page: 1, at: [60, 398, 300, 410], url: 'https://example.org/plan' }]))
  const place = placer(doc.paper!)
  const total = place(finding({ kind: 'total', text: 'Total, 2026: 2,365', page: 1 })).at!
  assert.ok(total.length === 1 && near(total[0][1], 420 / 595), `on the figure: ${total}`)
  assert.ok(place(finding({ kind: 'link', text: 'https://example.org/plan', page: 1 })).at, 'a link that isn’t printed')
  assert.equal(place(finding({ kind: 'quote', text: `${filler}`, ours: true })).at, undefined)
})

test('in a Word file, the words themselves are marked', () => {
  const doc = fromHtml('<h1>Costs</h1><p>He called it “a fair chance to explain the case” in May.</p><table><tr><td>Office</td><td>2026</td></tr><tr><td>Total</td><td>2,365</td></tr></table>')
  const [[block, from, to]] = placer(doc.paper!)(finding({ kind: 'quote', text: 'a fair chance to explain the case' })).words!
  assert.equal(doc.paper!.blocks![block].text.slice(from, to), '“a fair chance to explain the case”')
  const [[row, start, end]] = placer(doc.paper!)(finding({ kind: 'total', text: 'Total, 2026: 2,365' })).words!
  assert.equal(doc.paper!.blocks![row].text.slice(start, end), '2,365')
})

test('two texts are compared word by word', () => {
  const { one, two, before, after } = compareWords('there may never exist valid reasons to ignore an item', 'the adjective mean that there may exist valid reasons to ignore an item, but')
  assert.deepEqual(one.filter(piece => !piece.same).map(piece => piece.text), ['never'])
  assert.ok(two.every(piece => piece.same))
  assert.equal(before, 'the adjective mean that')
  assert.equal(after, 'but')
})

test('neighbouring numbers are named together', () => {
  assert.equal(nameOf(finding({ label: '21, 22, 23, 24, 31, 32' })), 'Sources 21–24, 31 and 32')
  assert.equal(nameOf(finding({ label: '59, 60' })), 'Sources 59 and 60')
  assert.equal(nameOf(finding({ label: '7' })), 'Source 7')
  assert.equal(nameOf(finding({ kind: 'trace', label: '2' })), 'AI leftover in source 2')
})

test('a page is drawn once and kept, and nothing is drawn after the report is deleted', async () => {
  const report = await store.create('a.pdf', 'pdf', pdfOf([column(Array(12).fill(filler), 60, 700)]))
  const [first, twin] = await Promise.all([drawPage(report.id, 1, 'mini'), drawPage(report.id, 1, 'mini')])
  assert.equal(Buffer.from(first!.slice(8, 12)).toString(), 'WEBP')
  assert.deepEqual(first, twin)
  assert.deepEqual(new Uint8Array(await readFile(join(folder, 'reports', report.id, 'pages', '1-mini.webp'))), first)
  assert.equal(await drawPage(report.id, 2, 'page'), null, 'there’s no second page')
  const late = drawPage(report.id, 1, 'page')
  await letGo(report.id)
  await store.remove(report.id)
  await late
  assert.equal(await drawPage(report.id, 1, 'cover'), null)
  assert.throws(() => statSync(join(folder, 'reports', report.id)), 'nothing of it is left')
})
