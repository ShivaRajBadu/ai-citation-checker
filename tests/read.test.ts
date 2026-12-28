import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTotals } from '../lib/check/total.ts'
import { quotesIn } from '../lib/check/quote.ts'
import { fromHtml } from '../lib/read/docx.ts'
import { kindOf, read } from '../lib/read/index.ts'
import { respacer } from '../lib/read/pdf.ts'
import { ReadProblem } from '../lib/read/types.ts'
import { mark } from '../lib/text.ts'
import { type Bit, column, pdfOf } from './pdf.ts'

const filler = 'The programme was reviewed twice during the year and changed after each review.'

test('a PDF’s reference list is cut into entries, with the links behind the words', async () => {
  const list = ['1. Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', '2. Commonwealth Ombudsman. Annual Report and Review of Decisions, with', '2017 figures for every state. Canberra; 2018. Read it here.', '3. Citron DK. Technological due process. Wash Univ Law Rev. 2008;85(6):1249.']
  const doc = await read(pdfOf([
    [{ x: 60, y: 760, text: 'Review of the Programme', size: 22 }, ...column(Array(12).fill(filler), 60, 700), { x: 60, y: 40, text: 'Review of the Programme 1' }],
    [{ x: 60, y: 760, text: 'References', size: 16 }, ...column(list, 60, 720), { x: 60, y: 40, text: 'Review of the Programme 2' }],
  ], [{ page: 2, at: [60, 690, 400, 702], url: 'https://example.org/report-2017.pdf' }]))
  assert.equal(doc.title, 'Review of the Programme')
  assert.deepEqual(doc.entries.map(entry => entry.label), ['1', '2', '3'])
  assert.match(doc.entries[1].text, /^Commonwealth Ombudsman\..* with 2017 figures for every state/)
  assert.deepEqual(doc.entries[1].links, ['https://example.org/report-2017.pdf'])
  assert.equal(doc.entries[2].page, 2)
  assert.ok(!doc.paras.some(para => para.text.includes('Princeton')), 'the list isn’t running text')
})

test('a list whose heading is repeated on every page is read from its first page, footnotes included', async () => {
  const page = (number: number, names: string[]) => [{ x: 60, y: 760, text: 'H. Reference List', size: 16 }, ...column([`This list holds every source of the review.`], 60, 735), ...names.map((name, at) => ({ x: 60, y: 700 - at * 30, text: `${name}, The Story of Regulation Volume ${number} (Oxford University Press, 20${number}${at}).` }))]
  const doc = await read(pdfOf([
    [{ x: 60, y: 780, text: 'Review of the Programme', size: 22 }, ...column(Array(16).fill(filler), 60, 740), { x: 60, y: 92, text: '1', size: 5 }, { x: 66, y: 90, text: 'John Braithwaite, Regulatory Capitalism (Edward Elgar, 2008) 96.', size: 7 }],
    page(1, ['Ian Ayres', 'Tom Tyler', 'Ann Oakley']), page(2, ['Bo Rothstein', 'Eva Cox']), page(1, ['Karen Yeung', 'Terry Carney', 'Julia Black']),
  ]))
  assert.deepEqual(doc.entries.map(entry => entry.text.split(',')[0]), ['Ian Ayres', 'Tom Tyler', 'Ann Oakley', 'Bo Rothstein', 'Eva Cox', 'Karen Yeung', 'Terry Carney', 'Julia Black', 'John Braithwaite'])
})

test('two columns are read one after the other', async () => {
  const left = Array.from({ length: 14 }, (_, at) => `Left line number ${at + 1} of the first column`), right = left.map(line => line.replace('Left', 'Right').replace('first', 'second'))
  const doc = await read(pdfOf([[{ x: 50, y: 790, text: 'A title over both columns of this page, set large', size: 18 }, ...column(left, 50, 740, 9), ...column(right, 320, 740, 9)]]))
  const text = doc.paras.map(para => para.text).join(' ')
  assert.ok(text.indexOf('Left line number 14') < text.indexOf('Right line number 1 '), text.slice(0, 300))
})

test('footnotes are read when there is no reference list, and a raised number ties a quote to its note', async () => {
  const doc = await read(pdfOf([[
    ...column([filler, filler, 'He said “the system did not give people a fair chance to explain”.'], 60, 700),
    { x: 346, y: 678, text: '1', size: 6 },
    ...column([filler, filler, filler], 60, 640),
    { x: 60, y: 92, text: '1', size: 5 }, { x: 66, y: 90, text: 'Commonwealth Ombudsman, Annual Report (Report No 3, 2017) 12.', size: 7 }, { x: 540, y: 90, text: '14', size: 7 },
  ]]))
  assert.equal(doc.entries.length, 1)
  assert.equal(doc.entries[0].text, 'Commonwealth Ombudsman, Annual Report (Report No 3, 2017) 12.')
  assert.equal(quotesIn(doc.paras, doc.entries)[0]?.entry?.label, '1')
})

test('a page range at the start of a line is not a new footnote', async () => {
  const doc = await read(pdfOf([[
    ...column(Array(8).fill(filler), 60, 740),
    ...column(['1 Ghosh A. Vitamin D and children in cities. Indian J Endocrinol Metab. 2014;18(Suppl', '1), S39–S47. doi:10.4103/2230-8210.145073.', '2 Oliveira B. Sugar at school. Public Health Nutr. 2019;22(5):934–', '941. doi:10.1017/S1368980018003762.'], 60, 120, 7),
  ]]))
  assert.deepEqual(doc.entries.map(entry => entry.label), ['1', '2'])
  assert.match(doc.entries[0].text, /18\(Suppl 1\), S39–S47/)
  assert.match(doc.entries[1].text, /934–\s?941\. doi/)
})

test('one misread number doesn’t hide the footnotes after it, and numbers may start again on every page', async () => {
  const note = (number: number, year: number) => `${number} Tom Tyler, The Story of Regulation Volume ${number} (Oxford University Press, ${year}).`
  const page = (notes: string[]) => [...column(Array(10).fill(filler), 60, 740), ...column(notes, 60, 140, 7)]
  const rising = await read(pdfOf([page([note(1, 2001), note(2, 2002)]), page(['88 Percent of all cases closed in 2019 by the office', note(3, 2003)]), page([note(4, 2004), note(5, 2005)])]))
  assert.deepEqual(rising.entries.map(entry => entry.label), ['1', '2', '3', '4', '5'])
  const again = await read(pdfOf([page([note(1, 2001), note(2, 2002)]), page([note(1, 2003)]), page([note(1, 2004), note(2, 2005)])]))
  assert.deepEqual(again.entries.map(entry => entry.label), ['1', '2', '1', '1', '2'])
})

/** A footnote with a small raised number, the way most programs set it. */
const raised = (number: number, y: number, text: string): Bit[] => [{ x: 60, y: y + 1.5, text: String(number), size: 3.5 }, { x: 65, y, text, size: 6 }]
const authors = ['Tom Tyler', 'Ian Ayres', 'Ann Oakley', 'Bo Rothstein', 'Eva Cox', 'Karen Yeung', 'Terry Carney']
const book = (number: number) => `${authors[number - 1]}, The Story of Regulation Volume ${number} (Oxford University Press, 20${10 + number}).`

test('a page number at the same height doesn’t take the number of a note with it', async () => {
  const page = (number: number, x: number, notes: Bit[]) => [...column(Array(10).fill(filler), 60, 740), ...notes, { x, y: 40.9, text: String(number), size: 9 }]
  const doc = await read(pdfOf([page(17, 540, [...raised(1, 56, book(1)), ...raised(2, 48, book(2)), ...raised(3, 40, book(3))]), page(18, 46, [...raised(4, 48, book(4)), ...raised(5, 40, book(5))])]))
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text]), [1, 2, 3, 4, 5].map(number => [String(number), book(number)]))
})

test('a plain number set apart from its note is not taken for a page number', async () => {
  const note = (number: number, y: number): Bit[] => [{ x: 60, y, text: String(number), size: 7 }, { x: 82, y, text: book(number), size: 7 }]
  const page = (number: number, x: number, notes: Bit[]) => [...column(Array(10).fill(filler), 60, 740), ...notes, { x, y: 40, text: String(number), size: 7 }]
  // Note 4 stands on page 4 and note 5 on page 5, so the value alone doesn't tell the two apart.
  const doc = await read(pdfOf([page(3, 540, [...note(1, 60), ...note(2, 50), ...note(3, 40)]), page(4, 540, note(4, 40)), page(5, 540, note(5, 40)), page(6, 30, [...note(6, 50), ...note(7, 40)])]))
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text]), [1, 2, 3, 4, 5, 6, 7].map(number => [String(number), book(number)]))
})

test('a note’s number goes to its own text, also from a tab away or beside the last line of another column', async () => {
  const far = (number: number, y: number): Bit[] => [{ x: 60, y: y + 2.5, text: String(number), size: 5 }, { x: 95, y, text: book(number), size: 8 }]
  const doc = await read(pdfOf([[...column(Array(10).fill(filler), 60, 740), ...far(1, 90), ...far(2, 78), ...raised(3, 60, book(3)), { x: 300, y: 60.2, text: 'not applied.', size: 10 }]]))
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text]), [1, 2, 3].map(number => [String(number), book(number)]))
})

test('small notes under a chart don’t swallow the footnotes after them, and a date or a page number isn’t a note', async () => {
  const chart = (y: number): Bit[] => column(['Notes', '1 In autumn 2023, we asked 89 offices.', '2 The question was about their plans.', '3 Figures may not add up.', '25 February 2020. Source: the office.'], 60, y, 7)
  const page = (number: number, notes: number[]) => [...column(Array(10).fill(filler), 60, 740), ...chart(400), ...column(Array(4).fill(filler), 60, 340), ...notes.map((note, at) => ({ x: 60, y: 60 - at * 9, text: `${note} ${book(note)}`, size: 7 })),
    { x: 60, y: 28, text: 'Table 4: Offices', size: 8 }, { x: 500, y: 29.4, text: String(number), size: 8 }]
  const doc = await read(pdfOf([page(141, [1]), page(142, [2, 3]), page(143, [4])]))
  assert.deepEqual(doc.entries.filter(entry => entry.text.includes('Volume')).map(entry => entry.label), ['1', '2', '3', '4'])
  assert.ok(!doc.entries.some(entry => entry.label === '25'))
  assert.ok(!doc.paras.some(para => para.text.includes(mark('142'))), 'a page number isn’t raised')
})

test('the heading of the source list may stand small at the top of its pages too, and a line of figures belongs to its note', async () => {
  const head: Bit = { x: 440, y: 812, text: 'References', size: 8 }, list = (from: number) => [0, 1, 2].map(at => ({ x: 60, y: 700 - at * 30, text: book(from + at), size: 10 }))
  const doc = await read(pdfOf([
    [...column(Array(12).fill(filler), 60, 740), ...raised(1, 52, 'Karen Yeung, A Study of Digital Technologies (Council of Europe Report,'), { x: 60, y: 44, text: '2020) 18–21.', size: 6 }, { x: 300, y: 28, text: '1', size: 8 }],
    [head, { x: 60, y: 740, text: 'References', size: 20 }, ...list(1), { x: 300, y: 28, text: '2', size: 8 }],
    // In a book, only every second page has it. The next chapter isn't a source, even with a year in it.
    [...list(4), { x: 300, y: 28, text: '3', size: 8 }], [head, ...list(7).slice(0, 1), { x: 300, y: 28, text: '4', size: 8 }], [{ x: 60, y: 740, text: 'What we were asked', size: 20 }, ...column(['The office must publish a draft in 2018.'], 60, 700)],
  ]))
  assert.deepEqual(doc.entries.map(entry => entry.text), [...[1, 2, 3, 4, 5, 6, 7].map(book), 'Karen Yeung, A Study of Digital Technologies (Council of Europe Report, 2020) 18–21.'])
})

test('the list of every chapter is read, however short, and a quote finds the source of its own chapter', async () => {
  const chapter = (number: number, sources: string[]): Bit[] => [{ x: 60, y: 760, text: ['What we found', 'What it cost', 'What comes next'][number - 1], size: 20 }, ...column([filler, filler, 'He said “the system did not give people a fair chance to explain”.'], 60, 740), { x: 346, y: 718, text: '1', size: 6 }, ...column(Array(5).fill(filler), 60, 690),
    { x: 60, y: 600, text: 'References', size: 14 }, ...column(sources, 60, 570)]
  const doc = await read(pdfOf([chapter(1, [`1. ${book(1)}`, `2. ${book(2)}`, `3. ${book(3)}`]), chapter(2, [`1. ${book(4)}`, `2. ${book(5)}`]), [{ x: 60, y: 760, text: 'What comes next', size: 20 }, ...column(Array(9).fill(filler), 60, 740)]]))
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text]), [['1', book(1)], ['2', book(2)], ['3', book(3)], ['1', book(4)], ['2', book(5)]])
  assert.deepEqual(quotesIn(doc.paras, doc.entries).map(quote => quote.entry?.text), [book(1), book(4)])
})

test('years with a letter count, and a list that can’t be cut up is not passed over', async () => {
  const page = (list: string[]) => pdfOf([[...column(Array(12).fill(filler), 60, 740)], [{ x: 60, y: 760, text: 'References', size: 16 }, ...column(list, 60, 720)]])
  const list = ['Office of the Auditor (2017a). Medium-term planning. Wellington: Author.', 'Office of the Auditor (2017b). Investing in schools. Wellington: Author.', 'Pickens, D. (2017). Efficiency and performance. Wellington: Author.', 'Dunn, P. (forthcoming). Taking stock. Wellington: Author.']
  assert.deepEqual((await read(page(list))).entries.map(entry => entry.text), list)
  const drawn = await read(page(['Tyler', 'Law and order', 'Princeton', 'Ayres', 'Regulation', 'Oxford']))
  assert.equal(drawn.entries.length, 0)
  assert.equal(drawn.unread, 2)
})

test('a list in a table keeps its count on every page, under the title of the page and the title of the table', async () => {
  const page = (from: number, to: number): Bit[] => [{ x: 60, y: 780, text: 'H. Reference List', size: 20 }, { x: 60, y: 745, text: 'Reference List', size: 10 },
    ...Array.from({ length: to - from + 1 }, (_, at) => [{ x: 60, y: 720 - at * 26, text: String(from + at), size: 10 }, { x: 100, y: 720 - at * 26, text: book(((from + at - 1) % 7) + 1).replace('Volume', `Part ${from + at} Volume`), size: 10 }]).flat()]
  const doc = await read(pdfOf([[...column(Array(20).fill(filler), 60, 740)], [...column(Array(20).fill(filler), 60, 740)], page(1, 12), page(13, 24), page(25, 30)]))
  assert.deepEqual(doc.entries.map(entry => Number(entry.label)), Array.from({ length: 30 }, (_, at) => at + 1))
  assert.equal(doc.unread, undefined)
})

test('a short note at the foot of many pages is not taken for a repeated heading', async () => {
  const page = (number: number, notes: Bit[]) => [...column(Array(10).fill(filler), 60, 740), ...notes, { x: 60, y: 22, text: `${number + 20} Annual review of the programme`, size: 7 }]
  const doc = await read(pdfOf([page(1, [...raised(1, 50, book(1)), ...raised(2, 41, 'Ibid.')]), page(2, raised(3, 41, 'Ibid.')), page(3, raised(4, 41, 'Ibid.')), page(4, [...raised(5, 50, book(5)), ...raised(6, 41, 'Ibid.')])]))
  assert.deepEqual(doc.entries.map(entry => entry.label), ['1', '2', '3', '4', '5', '6'])
  assert.ok(![...doc.paras, ...doc.entries].some(one => one.text.includes('Annual review')), 'the heading itself is left out')
})

test('every numbered note is kept, also one without a year, a link or a page number', async () => {
  const notes = [book(1), 'Calculations made from references 1 and 3.', book(3), '42 U.S.C.300aa-27.', 'Staff told us this in person.']
  const table = column(['1 Not effective', '2 Not applicable', '3 Partly effective'], 60, 400, 8)
  const doc = await read(pdfOf([[...column(Array(10).fill(filler), 60, 740), ...table, ...notes.flatMap((text, at) => raised(at + 1, 90 - at * 9, text))]]))
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text]), notes.map((text, at) => [String(at + 1), text]))
  assert.ok(doc.paras.some(para => para.text.includes('Not applicable')), 'small print with numbers isn’t a note')
  // Where the numbers start again on every page, the raised number in the text says that it's a note.
  const page = (notes: Bit[]) => [...column([filler, filler, 'Most people were never told about it.'], 60, 700), { x: 224, y: 677, text: '1', size: 6 }, ...column(Array(6).fill(filler), 60, 640), ...notes]
  const again = await read(pdfOf([page([...raised(1, 50, book(1)), ...raised(2, 41, book(2))]), page(raised(1, 41, 'This leaves out people on a pension.')), page(raised(1, 41, book(3)))]))
  assert.deepEqual(again.entries.map(entry => entry.label), ['1', '2', '1', '1'])
  const list = await read(pdfOf([[...column(Array(12).fill(filler), 60, 700)], [{ x: 60, y: 760, text: 'References', size: 16 }, ...column([`1. ${book(1)}`, '2. Commonwealth Ombudsman. Handling complaints.', `3. ${book(3)}`], 60, 720)]]))
  assert.deepEqual(list.entries.map(entry => entry.label), ['1', '2', '3'])
})

test('a table keeps its columns, so its total can be checked', async () => {
  const rows = [['Region', '2023', '2024'], ['North', '1,200', '1,310'], ['South', '800', '790'], ['West', '150', '165'], ['Total', '2,150', '2,365']]
  const doc = await read(pdfOf([[...column(Array(6).fill(filler), 60, 740), ...rows.flatMap((row, at) => row.map((text, column) => ({ x: [60, 260, 400][column], y: 600 - at * 18, text })))]]))
  assert.equal(doc.tables.length, 1)
  assert.deepEqual(checkTotals(doc.tables[0]).map(one => [one.status, one.text]), [['found', 'Total, 2023: 2,150'], ['look', 'Total, 2024: 2,365']])
})

test('false gaps inside words are closed with the letters the file holds', () => {
  const respace = respacer('82 Lisa Burton Crawford,\u0002 The Rule of Law\u0002(Federation Press, 2021) 45–6.')
  assert.equal(respace('Lis a Burton Craw ford, The Rule of Law (Fed eration Press, 2021) 45–6.'), 'Lisa Burton Crawford, The Rule of Law (Federation Press, 2021) 45–6.')
  assert.equal(respace(`${mark('82')} Lis a Burton`), `${mark('82')} Lisa Burton`)
  assert.equal(respacer('\u0002Ibid. \u000243 \u0002Ibid, above n (41).')(`${mark('43')} I bid, abo ve n (41).`), `${mark('43')} Ibid, above n (41).`, 'the mark stays around its number')
  assert.equal(respace('Something else entirely'), 'Something else entirely')
})

test('files that can’t be checked say why', async () => {
  await assert.rejects(read(pdfOf([[]])), (problem: Error) => problem instanceof ReadProblem && /only pictures of pages/.test(problem.message))
  await assert.rejects(read(new TextEncoder().encode('%PDF-1.7 nothing here')), ReadProblem)
  await assert.rejects(read(new TextEncoder().encode('just text')), ReadProblem)
  assert.equal(kindOf(new TextEncoder().encode('PK\u0003\u0004 a zip without a document')), null)
})

test('a Word file gives its headings, footnotes, reference list, links and tables', () => {
  const doc = fromHtml(`<h1>Annual Review</h1><p>He said “the system did not give people a fair chance to explain”.<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup> See <a href="https://example.org/data">the data</a>.</p>
    <h2>Costs</h2><table><tr><td>Item</td><td>2024</td></tr><tr><td>Rent</td><td>100</td></tr><tr><td>Pay</td><td>400</td></tr><tr><td>Total</td><td>520</td></tr></table>
    <h2>References</h2><ol><li>Tyler TR. Why People Obey the Law. Princeton University Press; 2006.</li><li>Citron DK. Technological due process. 2008;85(6):1249. <a href="https://example.org/citron">Link</a></li></ol>
    <h2>Appendix A</h2><p>More words after the list, written in 2024.</p>
    <ol><li id="footnote-1"><p>Commonwealth Ombudsman, Annual Report (2017) 12. <a href="#footnote-ref-1">↑</a></p></li></ol>`)
  assert.equal(doc.title, 'Annual Review')
  assert.deepEqual(doc.entries.map(entry => entry.label), ['1', '2', 'footnote1'])
  assert.deepEqual(doc.entries[1].links, ['https://example.org/citron'])
  assert.equal(doc.entries[2].text, 'Commonwealth Ombudsman, Annual Report (2017) 12. ↑'.replace(' ↑', ''))
  assert.deepEqual(doc.links.map(link => link.url), ['https://example.org/data'])
  assert.equal(quotesIn(doc.paras, doc.entries)[0].entry?.label, 'footnote1')
  assert.equal(checkTotals(doc.tables[0])[0].status, 'look')
  assert.equal(doc.tables[0].under, 'Costs')
  assert.ok(doc.paras.some(para => para.text.startsWith('More words after the list')))
})

test('in a Word file every numbered note and source is kept, and other numbered lists aren’t', () => {
  const doc = fromHtml(`<h1>Annual Review</h1><p>Most people were never told.<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup></p>
    <h2>References</h2><ol><li>Tyler TR. Why People Obey the Law. 2006.</li><li>Commonwealth Ombudsman. Handling complaints.</li><li>Citron DK. Technological due process. 2008;85(6):1249.</li></ol>
    <p>What happens next</p><ol><li>Talk to the staff.</li><li>Write to everyone.</li></ol>
    <ol><li id="footnote-1"><p>Staff told us this in person. <a href="#footnote-ref-1">↑</a></p></li></ol>`)
  assert.deepEqual(doc.entries.map(entry => [entry.label, entry.text.split('.')[0]]), [['1', 'Tyler TR'], ['2', 'Commonwealth Ombudsman'], ['3', 'Citron DK'], ['footnote1', 'Staff told us this in person']])
  // Word's own ids for the notes start at 2 here. The reader of the report sees 1 and 2.
  const ids = fromHtml(`<h1>Annual Review</h1><p>He said “the system did not give people a fair chance to explain”.<sup><a href="#footnote-3" id="footnote-ref-3">[1]</a></sup> And so on.<sup><a href="#footnote-2" id="footnote-ref-2">[2]</a></sup></p>
    <ol><li id="footnote-3"><p>Commonwealth Ombudsman, Annual Report (2017) 12. <a href="#footnote-ref-3">↑</a></p></li><li id="footnote-2"><p>Ibid. <a href="#footnote-ref-2">↑</a></p></li></ol>`)
  assert.deepEqual(ids.entries.map(entry => [entry.label, entry.text]), [['footnote1', 'Commonwealth Ombudsman, Annual Report (2017) 12.'], ['footnote2', 'Ibid.']])
  assert.equal(quotesIn(ids.paras, ids.entries)[0].entry?.label, 'footnote1')
  const typed = fromHtml(`<h1>Annual Review</h1><p>Text.</p><h2>References</h2><p>[1] Tyler TR. Why People Obey the Law. 2006.</p><p>[2] Commonwealth Ombudsman. Handling complaints.</p><p>Thanks to everyone.</p>`)
  assert.deepEqual(typed.entries.map(entry => entry.label), ['1', '2'])
  const table = fromHtml(`<h1>Annual Review</h1><p>Text.</p><h2>References</h2><table><tr><td>No</td><td>Source</td></tr><tr><td>1</td><td>Tyler TR. Why People Obey the Law. 2006.</td></tr><tr><td>2</td><td>Commonwealth Ombudsman. Handling complaints.</td></tr></table>`)
  assert.deepEqual(table.entries.map(entry => [entry.label, entry.text]), [['1', 'Tyler TR. Why People Obey the Law. 2006.'], ['2', 'Commonwealth Ombudsman. Handling complaints.']])
})

test('what follows the last source without a heading isn’t part of it', async () => {
  const list = ['1. Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', '2. Citron DK. Technological due process. 2008;85(6):1249-1313.', '3. Cigna. Loneliness and the workplace: 2020 report. Cigna; 2020.']
  const doc = await read(pdfOf([
    [{ x: 60, y: 760, text: 'Review of the Programme', size: 22 }, ...column(Array(12).fill(filler), 60, 700)],
    [{ x: 60, y: 760, text: 'References', size: 16 }, ...column(list, 60, 720), ...column(['This report was prepared for the council by its own staff.', 'Nobody else has checked it.'], 60, 650)],
  ]))
  assert.equal(doc.entries.length, 3)
  assert.equal(doc.entries[2].text, 'Cigna. Loneliness and the workplace: 2020 report. Cigna; 2020.')
  assert.ok(doc.paras.some(para => para.text.startsWith('This report was prepared')), 'it’s running text again')
})
