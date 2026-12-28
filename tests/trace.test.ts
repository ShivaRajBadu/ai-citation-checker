import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findTraces } from '../lib/check/trace.ts'
import type { Doc } from '../lib/read/types.ts'

const doc = (paras: string[], entries: string[] = [], links: string[] = []): Doc => ({
  kind: 'pdf', title: 'T', paras: paras.map(text => ({ text, page: 3 })), entries: entries.map((text, at) => ({ text, label: String(at + 1), links: [], page: 9 })), tables: [], links: links.map(url => ({ url, text: url, page: 5 })),
})

test('marks that AI tools leave behind are found, wherever they are', () => {
  const found = findTraces(doc(
    ['Insurance is dear. Commonwealth Fund. https://doi.org/10.26099/7avy-fc29:contentReference[oaicite:3]{index=3}', 'It was reported widely【4:0†source】.', 'Costs rose in 2024 [cite: 12, 14].'],
    ['Department of Employment, Consultation Outcomes (2024) https://www.dewr.gov.au/about dewr.gov.au+2dewr.gov.au+2'],
    ['https://example.org/a?utm_source=chatgpt.com'],
  ))
  assert.deepEqual(found.map(one => one.page), [3, 3, 3, 5, 9])
  assert.ok(found.every(one => one.kind === 'trace' && one.status === 'look'))
  assert.equal(found[4].label, '1')
  assert.match(found[0].evidence[0].quote ?? '', /oaicite:3/)
  assert.equal(found[4].evidence[0].quote, 'dewr.gov.au+2 dewr.gov.au+2')
})

test('a leftover in a footnote and in the list at the end is one leftover', () => {
  const both = doc([], ['Digital Service Standard (2020) https://www.digital.gov.au/a.pdfdigital.gov.au+10dta.gov.au+10', 'Digital Service Standard (2020). https://www.digital.gov.au/ a.pdfdigital.gov.au+10dta.gov.au+10'])
  both.entries[1].label = '1'
  both.entries[1].page = 4
  assert.deepEqual(findTraces(both).map(one => [one.label, one.page]), [['1', 4]])
})

test('ordinary text isn’t mistaken for a leftover', () => {
  assert.deepEqual(findTraces(doc(['Turn 3 pages and view 2 maps. Write to name+2@example.org. See note [12] and utm_source=newsletter. The language model was trained in 2024.'], ['Smith J. Models of language. 2020;12(3):4+.'], ['https://example.org/?utm_source=mail'])), [])
})
