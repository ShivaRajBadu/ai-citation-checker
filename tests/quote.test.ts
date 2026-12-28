import assert from 'node:assert/strict'
import { test } from 'node:test'
import { find, quotesIn } from '../lib/check/quote.ts'
import type { Entry } from '../lib/read/types.ts'
import { mark } from '../lib/text.ts'

const page = 'The Ombudsman wrote: “The system didn’t give people a fair chance to explain,” and he asked for changes. Staff had raised the same con-cern in 2016, before the first letters went out.'

test('the exact words are found whatever the quotation marks and line breaks', () => {
  assert.ok(find(page, "The system didn't give people a fair chance to explain"))
  assert.ok(find(page, 'Staff had raised the same concern in 2016, before the first letters went out'))
  assert.ok(find(page, 'The system didn’t give people a fair chance … and he asked for changes'))
  assert.ok(find(page, '[The scheme] didn’t give people a fair chance to explain'))
})

test('changed words, or the right words in the wrong order, are not', () => {
  assert.equal(find(page, 'The system never gave people a fair chance to explain'), null)
  assert.equal(find(page, 'he asked for changes … The system didn’t give people a fair chance'), null)
})

const entries: Entry[] = [
  { label: '1', text: 'Commonwealth Ombudsman, Annual Report (2017) https://example.org/a', links: [] },
  { label: '2', text: 'Ibid 12.', links: [] },
  { label: '3', text: 'Carney T. Robo-debt illegality. Alternative Law Journal. 2019;44(1):4-10.', links: [] },
]

test('a quote is tied to the source its number points to', () => {
  const [one] = quotesIn([{ text: `He said “the system did not give people a fair chance to explain”.${mark('3')} Then he left.`, page: 4 }], entries)
  assert.equal(one.entry?.label, '3')
  assert.equal(one.page, 4)
  const [back] = quotesIn([{ text: `“The system did not give people a fair chance to explain”${mark('2')}` }], entries)
  assert.equal(back.entry?.label, '1', 'ibid means the source before it')
  const [named] = quotesIn([{ text: 'As Carney (2019) put it, “the system did not give people a fair chance to explain”.' }], entries)
  assert.equal(named.entry?.label, '3')
})

test('a quote belongs to the source cited with it, not to one that only happens to hold the name and the year', () => {
  const words = '“the ability of agencies to improve services through transformational change”'
  const listed: Entry[] = ['Cabinet Office. (2017). Cabinet manual 2017. Retrieved 17 June 2018 from www.example.org/manual', 'Office of the Minister of State Services. (2018). Capping of core government administration.', 'Pickens, D. (2015). Performance.', 'Robertson, G. (2018a). Speech one.', 'Robertson, G. (2018b). Speech two.'].map(text => ({ text, links: [] }))
  const tied = (text: string) => quotesIn([{ text }], listed)[0].entry?.text.slice(0, 22)
  assert.equal(tied(`Controls can restrict ${words} (Office of the Minister of State Services, 2018, p. 2).`), 'Office of the Minister')
  assert.equal(tied(`This was seen before (Pickens, 2015). Now they restrict ${words} (Cabinet Office, 2017, p. 9).`), 'Cabinet Office. (2017)')
  assert.equal(tied(`He spoke about ${words} (Robertson, 2018b).`), 'Robertson, G. (2018b).')
  assert.equal(tied(`He spoke about ${words} (Robertson, 2018).`), undefined, 'two sources fit')
})

test('short phrases and titles of sources aren’t treated as quotes, and a quote without a source has none', () => {
  assert.deepEqual(quotesIn([{ text: 'They call it “robo-debt”, a “new way of working”.' }], entries), [])
  const listed: Entry[] = [{ label: '1', text: 'A Smith, ‘The long and winding road to a fair system for all’ (2019) 1 Law 2', links: [] }]
  assert.deepEqual(quotesIn([{ text: 'See “The long and winding road to a fair system for all”.' }], listed), [])
  assert.equal(quotesIn([{ text: 'One worker told us: “we never knew what the computer would do next week”.' }], entries)[0].entry, undefined)
})
