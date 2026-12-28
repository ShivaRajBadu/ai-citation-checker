import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import dns from 'node:dns'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Entry } from '../lib/read/types.ts'
import { mark } from '../lib/text.ts'

// The answers of catalogues and websites are put in the cache beforehand, so nothing here touches the internet. This makes sure of it.
const asked: string[] = [], real = dns.lookup
dns.lookup = ((host: string, ...rest: unknown[]) => {
  if (host === 'localhost') return (real as unknown as (...all: unknown[]) => void)(host, ...rest)
  asked.push(host)
  ;(rest.at(-1) as (problem: Error) => void)(new Error('offline'))
}) as typeof dns.lookup
syncBuiltinESMExports()
after(() => assert.deepEqual([...new Set(asked)], [], 'a test went to the internet'))
const folder = mkdtempSync(join(tmpdir(), 'citation-checker-'))
process.env.DATA_DIR = folder
const { save } = await import('../lib/keep.ts')
const { checkLink, checkSource, parts } = await import('../lib/check/source.ts')
const { checkQuote } = await import('../lib/check/quote.ts')
const { isInside, visit } = await import('../lib/check/visit.ts')
const { runChecks } = await import('../lib/run.ts')
const store = await import('../lib/store.ts')
const { placeOf } = await import('../lib/words.ts')
after(() => rmSync(folder, { recursive: true, force: true }))

const answer = (kind: string, key: string, value: unknown) => save(join(folder, 'cache', kind, createHash('sha256').update(key).digest('hex').slice(0, 32) + '.json'), JSON.stringify({ at: Date.now(), value }))
const entry = (text: string, links: string[] = [], label = '1'): Entry => ({ text, links, label })
const tyler = { title: 'Why People Obey the Law', also: [], authors: ['Tyler'], year: 2006, where: 'Princeton University Press', url: 'https://doi.org/10.1/tyler', from: 'OpenAlex' }

test('a source that a catalogue knows is confirmed', async () => {
  await answer('pubmed', 'why people obey the law', [])
  await answer('openalex', 'why people obey the law', [tyler])
  const result = await checkSource(entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006.'))
  assert.equal(result.status, 'found')
  assert.match(result.evidence[0].say, /Found in OpenAlex: “Why People Obey the Law”, Tyler, 2006/)
})

test('a real title under other names is shown with the real authors', async () => {
  await answer('crossref', 'why people obey the law crawford', [])
  await answer('books', 'why people obey the law', [])
  const result = await checkSource(entry('Crawford LB. Why People Obey the Law. Princeton University Press; 2006.'))
  assert.equal(result.status, 'look')
  assert.equal(result.say, 'A work with this title exists, but by other people.')
})

test('a source nobody knows is reported as not found, with the closest title', async () => {
  const title = 'the rule of law and administrative justice in the welfare state'
  for (const kind of ['pubmed', 'openalex', 'books']) await answer(kind, title, [])
  await answer('crossref', `${title} crawford`, [{ ...tyler, title: 'Administrative Justice in the Welfare State', authors: ['Adler'], from: 'Crossref' }])
  const result = await checkSource(entry('Crawford LB. The Rule of Law and Administrative Justice in the Welfare State. Federation Press; 2021.'))
  assert.equal(result.status, 'missing')
  assert.ok(result.evidence.some(one => one.say.includes('closest title in Crossref')))
})

test('a silent catalogue never makes a source look made up', async () => {
  const title = 'the new digital future for welfare: debts without legal proofs'
  await answer('pubmed', title, [])
  await answer('crossref', `${title} carney`, [])
  await answer('openalex', title.replace(':', ''), null)
  const result = await checkSource(entry('Carney T. The New Digital Future for Welfare: Debts Without Legal Proofs. UNSW Law Journal. 2018;41(1):1-16.'))
  assert.equal(result.status, 'look')
  assert.match(result.say, /OpenAlex, the largest catalogue, takes no more free searches today/)
  assert.doesNotMatch(result.say, /Open Library/, 'it was never asked about an article')
})

test('a chapter in no catalogue is tied to the book it stands in', async () => {
  const title = 'laws for machines and machine made laws', book = 'The Automated State'
  for (const kind of ['pubmed', 'openalex', 'books']) await answer(kind, title, [])
  await answer('books', 'laws for machines and machine-made laws', [])
  await answer('pubmed', 'laws for machines and machine-made laws', [])
  await answer('crossref', 'laws for machines and machine-made laws moses', [])
  await answer('openalex', book.toLowerCase(), [])
  await answer('books', book.toLowerCase(), [{ ...tyler, title: book, authors: ['Boughey'], year: 2021, from: 'Open Library' }])
  const result = await checkSource(entry('Moses L, ‘Laws for Machines and Machine-made Laws’ in Janina Boughey and Katie Miller (eds), The Automated State (Federation Press, 2021) 230.'))
  assert.equal(result.status, 'look')
  assert.match(result.say, /^The book exists/)
})

test('a note that is only a DOI is confirmed with what the DOI stands for', async () => {
  await answer('doi', '10.1001/jama.2021.10238', { work: { ...tyler, title: 'Trends in Consumption of Ultraprocessed Foods', authors: ['Wang'], year: 2021, from: 'the DOI register' } })
  const result = await checkSource(entry('https://doi.org/10.1001/jama.2021.10238.'))
  assert.equal(result.status, 'found')
  assert.match(result.evidence[0].say, /Trends in Consumption of Ultraprocessed Foods/)
})

test('a DOI whose record leaves out the name of the series is fine', async () => {
  await answer('doi', '10.1787/9789264255401-en', { work: { ...tyler, title: 'Being an Independent Regulator', authors: ['OECD'], year: 2016, from: 'the DOI register' } })
  assert.equal((await checkSource(entry('Organisation for Economic Co-operation and Development (OECD), Being an Independent Regulator, The Governance of Regulators (OECD Publishing 2016) <https://doi.org/10.1787/9789264255401-en>'))).status, 'found')
})

test('a DOI that belongs to something else is caught even when the source is real', async () => {
  await answer('doi', '10.1000/other', { work: { ...tyler, title: 'Soil Bacteria of the Andes', authors: ['Quispe'], from: 'the DOI register' } })
  const again = await checkSource(entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006. doi:10.1000/other'))
  assert.equal(again.status, 'look')
  assert.match(again.say, /DOI leads to something else/)
  // More words follow the DOI in a publisher's web address. That isn't a wrong DOI.
  await answer('doi', '10.1000/978/why-people-obey-the-law', null)
  await answer('doi', '10.1000/978', { work: { ...tyler, from: 'the DOI register' } })
  await answer('links', 'https://books.example.org/10.1000/978/why-people-obey-the-law', { state: 'shut', url: 'x', why: 'The site blocks automatic visits.' })
  const page = await checkSource(entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', ['https://books.example.org/10.1000/978/why-people-obey-the-law']))
  assert.equal(page.status, 'found')
})

const open = { state: 'open', url: 'https://example.org/a', why: 'The link opens.', title: 'Annual Report 2017', text: 'Annual Report 2017. ' + 'The office received many letters. '.repeat(20) + 'The system did not give people a fair chance to explain.' }

test('a web page is confirmed when it shows the title, and doubted when it doesn’t', async () => {
  await answer('links', 'https://example.org/a', open)
  assert.equal((await checkSource(entry('Commonwealth Ombudsman, Annual Report 2017 (Web Page, 2017) https://example.org/a', ['https://example.org/a']))).status, 'found')
  const other = await checkSource(entry('Commonwealth Ombudsman, Handling Complaints About Automated Debt Letters (Web Page, 2017) https://example.org/a', ['https://example.org/a']))
  assert.equal(other.status, 'look')
  assert.equal(other.say, 'The link opens, but this title isn’t on the page.')
  assert.match(other.evidence[0].say, /The page is called “Annual Report 2017”/)
  await answer('links', 'https://example.org/scan', { ...open, title: '', text: '' })
  assert.equal((await checkSource(entry('Commonwealth Ombudsman, Annual Report 2017 (Web Page, 2017) https://example.org/scan', ['https://example.org/scan']))).status, 'unchecked')
  // Nothing shows where the author ends here, so the name of the page has to tell.
  const named = async (text: string, title: string) => { await answer('links', 'https://example.org/named/' + title.length, { ...open, title }); return (await checkSource(entry(text, ['https://example.org/named/' + title.length]))).status }
  assert.equal(await named('Cabinet Office and Department for Science, Innovation & Technology, Ethics, Transparency and Accountability Framework for Automated Decision-Making, accessed February 2024.', 'Ethics, Transparency and Accountability Framework for Automated Decision-Making - GOV.UK'), 'found')
  assert.equal(await named('Cabinet Office, Public Bodies 2020, July 2021, accessed February 2024.', 'Public Bodies 2020 - GOV.UK'), 'found')
  assert.equal(await named('Cancer Research UK, Saving Money on Letters by Machine, July 2021, accessed February 2024.', 'Latest news | Cancer Research UK'), 'look')
  assert.equal(await named('HM Government, Saving Money on Letters by Machine, Department of Social Services, July 2021.', 'Home | Department of Social Services'), 'look')
  await answer('links', 'https://example.org/tcf', { ...open, title: 'TCF Public Data – October to December 2024 - Department of Employment' })
  assert.equal((await checkSource(entry('Department of Employment (Cth), Targeted Compliance Framework Public Data: October-December 2024 (2025) https://example.org/tcf', ['https://example.org/tcf']))).status, 'found')
})

test('a published source is not found when its link shows something else and no catalogue knows it', async () => {
  const title = 'the rule of law and administrative discretion'
  for (const kind of ['pubmed', 'openalex', 'books']) await answer(kind, title, [])
  await answer('crossref', `${title} lisa`, [])
  await answer('links', 'https://press.example.org/book', { ...open, title: 'The Rule of Law and the Australian Constitution - The Federation Press' })
  const result = await checkSource(entry('Lisa Burton Crawford, The Rule of Law and Administrative Discretion (Federation Press, 2021) 112. https://press.example.org/book', ['https://press.example.org/book']))
  assert.equal(result.status, 'missing')
  assert.ok(result.evidence.some(one => one.say.includes('The page is called “The Rule of Law and the Australian Constitution')))
})

test('a dead link is only called missing when the archive says it has no copy', async () => {
  const gone = { state: 'gone', url: 'x', why: 'The page is gone (error 404).' }
  await answer('links', 'https://example.org/gone', gone)
  await answer('links', 'https://example.org/kept', { ...gone, copy: { url: 'https://web.archive.org/web/2020/https://example.org/kept', date: '2020-01-02' } })
  await answer('links', 'https://example.org/silent', { ...gone, noArchive: true })
  await answer('links', 'https://example.org/shut', { state: 'shut', url: 'x', why: 'The site blocks automatic visits.' })
  assert.equal((await checkLink('https://example.org/gone')).status, 'missing')
  assert.equal((await checkLink('https://example.org/kept')).status, 'look')
  assert.equal((await checkLink('https://example.org/silent')).status, 'look')
  assert.equal((await checkLink('https://example.org/shut')).status, 'unchecked')
})

test('a quote is compared with the page its source points to', async () => {
  const from = entry('Commonwealth Ombudsman, Annual Report 2017', ['https://example.org/a'])
  assert.equal((await checkQuote({ text: 'The system did not give people a fair chance to explain', entry: from })).status, 'found')
  const wrong = await checkQuote({ text: 'The system never gave people any chance to explain themselves at all', entry: from })
  assert.equal(wrong.status, 'missing')
  assert.match(wrong.evidence[0].quote ?? '', /did not give people a fair chance/)
  assert.equal((await checkQuote({ text: 'x', entry: entry('Tyler, a book without a link') })).status, 'unchecked')
  assert.equal((await checkQuote({ text: 'minimal use of processed food with added sugar, salt or fat every single day', entry: from })).status, 'look', 'a page may only announce the document')
  await answer('links', 'https://example.org/a.pdf', { ...open, whole: true })
  assert.equal((await checkQuote({ text: 'minimal use of processed food with added sugar, salt or fat every single day', entry: entry('Commonwealth Ombudsman, Annual Report 2017', ['https://example.org/a.pdf']) })).status, 'missing')
})

test('a source cited several times is checked once, under all its numbers', async () => {
  const doc = { kind: 'pdf' as const, title: 'T', paras: [{ text: 'She said “nobody ever told us how the points were really counted”.' }], tables: [], links: [{ url: 'https://example.org/a', text: 'a' }],
    entries: [entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006. p. 12.', [], '1'), entry('Ibid.', [], '2'), entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006. p. 40.', [], '3')] }
  const { findings } = await runChecks(doc)
  assert.deepEqual(findings.map(one => [one.kind, one.label, one.status]), [['source', '1, 2, 3', 'found'], ['link', undefined, 'found'], ['quote', undefined, 'unchecked']])
  assert.match(findings[2].text, /1 quote has no source next to it/)
})

const cited = (...entries: [string, string][]) => ({ kind: 'pdf' as const, title: 'T', paras: [], tables: [], links: [], entries: entries.map(([label, text]) => entry(text, [], label)) })
const people = 'Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', act = 'Social Security (Administration) Act 1999 (Cth)'

test('notes that only point back count for the source they mean', async () => {
  const { findings } = await runChecks(cited(['1', people], ['2', 'Ibid 12.'], ['3', act], ['4', 'See above n 1.'], ['5', 'Tyler (n 1) 45.'], ['6', 'Ibid, above n (3), Table 19.'], ['7', 'Ibid.']))
  assert.deepEqual(findings.map(one => one.label), ['1, 2, 4, 5', '3, 6, 7'])
  // In a Word file, note 1 isn't number 1 of the source list.
  const word = await runChecks({ ...cited(['1', act], ['2', 'Commonwealth Ombudsman. Handling complaints.'], ['footnote1', people], ['footnote2', 'Tyler (n 1) 45.'], ['footnote3', 'Staff told us this in person.']), kind: 'docx' })
  assert.deepEqual(word.findings.map(placeOf), ['Source 1', 'Source in note 1, note 2', 'Source'])
  assert.deepEqual(word.findings[2].evidence.map(one => one.say), ['Source 2:', 'Note 3:'])
})

test('nothing is skipped in silence: neither a note that can’t be looked up nor a number that wasn’t found', async () => {
  const doc = cited(['1', people], ['2', 'Staff told us this in person.'], ['3', 'Ibid.'], ['6', 'Ibid.'], ['7', act])
  const { findings } = await runChecks(doc)
  assert.deepEqual(findings.map(one => [one.label, one.status, one.text]), [
    ['1', 'found', people], ['6', 'unchecked', 'Ibid.'], ['7', 'unchecked', act],
    [undefined, 'unchecked', '2 notes give no year, link or page number.'], [undefined, 'unchecked', 'Notes 4 and 5 weren’t found.'],
  ])
  assert.match(findings[1].say, /points to another one/)
  assert.deepEqual(findings[3].evidence.map(one => [one.say, one.quote]), [['Note 2:', 'Staff told us this in person.'], ['Note 3:', 'Ibid.']])
  // The raised numbers in the text say which notes there must be, also when none of them could be read.
  const lost = async (text: string, ...entries: [string, string][]) => (await runChecks({ ...cited(...entries), paras: [{ text }] })).findings.filter(one => !one.label).map(one => one.text)
  assert.deepEqual(await lost(`One${mark('1')} two${mark('2–4')} five${mark('5')}`), ['Notes 1–5 weren’t found.'])
  assert.deepEqual(await lost(`One${mark('1')} two${mark('2')}`, ['1', people]), ['Note 2 wasn’t found.'])
  assert.deepEqual(await lost(`Ten square metres, m${mark('2')}`), [], 'a square metre isn’t a note')
  assert.deepEqual(await lost(`The YP${mark('4')} plan${mark('1')} and the rest${mark('2')}, and more${mark('3')}`, ['1', people], ['2', act], ['3', 'Ibid.']), [], 'neither is a number in a name')
  assert.deepEqual(await lost('', ['1', people], ['42', act]), [], 'a stray number doesn’t make forty others missing')
  assert.match((await runChecks({ ...cited(), unread: 71 })).findings.map(one => `${placeOf(one)}: ${one.text}`)[0], /^Source, page 71: The source list couldn’t be read/)
})

test('a note in a Word file isn’t mixed up with the source list', async () => {
  const doc = { kind: 'docx' as const, title: 'T', paras: [], tables: [], links: [], entries: [entry('Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', [], '2'), entry('Social Security (Administration) Act 1999 (Cth)', [], 'footnote2')] }
  const { findings } = await runChecks(doc)
  assert.deepEqual(findings.map(placeOf), ['Source 2', 'Source in note 2'])
})

test('two sources by one office in one note stay two', async () => {
  const office = 'Department of Employment and Workplace Relations (Cth)'
  for (const page of ['one', 'two']) await answer('links', `https://example.org/${page}`, { ...open, title: 'Something else' })
  const doc = { kind: 'pdf' as const, title: 'T', paras: [], tables: [], links: [], entries: [
    entry(`${office}, Targeted Compliance Framework Overview (Web Page, 2023) https://example.org/one; ${office}, Workforce Australia Caseload Time Series (Report, 2025) https://example.org/two`, [], '9'),
    entry(`${office}, Targeted Compliance Framework Overview (Web Page 2023). https://example.org/one`, [], '9'),
  ] }
  assert.equal((await runChecks(doc)).findings.length, 2)
})

test('addresses inside a company’s own network are never opened', async () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '172.20.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'fe80::1', 'fd00::1', '64:ff9b::7f00:1', 'nonsense']) assert.ok(isInside(address), address)
  for (const address of ['8.8.8.8', '104.16.1.1', '2606:4700::1111']) assert.ok(!isInside(address), address)
  for (const url of ['http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://[::1]/', 'http://localhost:4330/', 'http://localhost/', 'file:///etc/passwd', 'http://169.254.169.254/latest/meta-data/', 'http://name:word@example.org/']) await assert.rejects(visit(url), { name: 'Error' }, url)
})

test('decisions survive changes made at the same moment, and deleting removes everything', async () => {
  const { id } = await store.create('Draft: final.pdf', 'pdf', new Uint8Array([1, 2, 3]))
  await store.update(id, report => { report.state = 'done'; report.findings = Array.from({ length: 20 }, (_, at) => ({ id: String(at), kind: 'link' as const, status: 'missing' as const, text: 'x', say: 'y', evidence: [] })) })
  await Promise.all(Array.from({ length: 20 }, (_, at) => store.update(id, report => { report.findings[at].decision = { verdict: 'fine', note: String(at), at: '' } })))
  assert.ok((await store.load(id))!.findings.every((one, at) => one.decision?.note === String(at)))
  assert.equal((await store.list())[0].open, 0)
  assert.equal(statSync(join(folder, 'reports', id, 'file')).mode & 0o077, 0, 'only the owner can read the file')

  const token = (await store.share(id, true))!
  assert.equal(await store.share(id, true), token, 'asking twice keeps the same link')
  assert.equal((await store.byToken(token))?.id, id)
  await store.share(id, false)
  assert.equal(await store.byToken(token), null, 'the old link is dead')
  const second = (await store.share(id, true))!
  assert.notEqual(second, token)
  await store.remove(id)
  assert.equal(await store.byToken(second), null)
  assert.deepEqual(readdirSync(join(folder, 'reports')), [])
  assert.deepEqual(readdirSync(join(folder, 'shares')), [])
})

test('made-up report and link names lead nowhere', async () => {
  for (const id of ['../../etc', '..', 'x', 'a/b/c/d/e/f/', '............']) { assert.equal(await store.load(id), null, id); await store.remove(id) }
  assert.equal(await store.byToken('../../../../etc/passwd'), null)
  assert.equal(await store.byToken('a'.repeat(22)), null)
})

test('the year after an author’s name doesn’t cut a source in two', () => {
  const text = 'Davis, C. G., & Goldfield, G. S. (2025). Limiting social media use decreases depression, anxiety, and fear of missing out. Psychology of Popular Media, 14(1), 1–11. (Published online 2023).'
  assert.equal(parts({ text, links: [], label: '388' }).length, 1)
  assert.equal(parts({ text: 'Terry Carney, Social Security Law and Policy (Federation Press, 2006) 5–7. Joel Handler, Law and the Search for Community (University Press, 1990).', links: [], label: '9' }).length, 2)
})
