import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addressesIn, closest, contains, doiIn, join } from '../lib/text.ts'

test('lines are joined the way a person reads them', () => {
  assert.equal(join(['It was sent to the com-', 'mittee in Paris-', 'Nord.']), 'It was sent to the committee in Paris- Nord.')
  assert.equal(join(['See https://www.finance.gov.au/government/comcover/risk-', 'services/management.pdf for more.']), 'See https://www.finance.gov.au/government/comcover/risk-services/management.pdf for more.')
  assert.equal(join(['Read it at https://example.org/report', 'The next sentence starts here.']), 'Read it at https://example.org/report The next sentence starts here.')
  assert.equal(join(['(Web Page, 2025) <https://www.sia.govt.nz/social-investment/what-is-', 'social-investment>.', 'Next']), '(Web Page, 2025) <https://www.sia.govt.nz/social-investment/what-is-social-investment>. Next')
  assert.equal(join(['See https://www.finance.gov.au/risk/element-1-embedding-risk-managemen', 't']), 'See https://www.finance.gov.au/risk/element-1-embedding-risk-management')
  assert.equal(join(['doi:10.1001/jama.', '2018.3060']), 'doi:10.1001/jama. 2018.3060')
})

test('“&” and “and” are the same word', () => {
  assert.equal(contains('Restorative Justice & Responsive Regulation', 'Restorative Justice and Responsive Regulation'), 1)
})

test('DOIs and web addresses lose the punctuation around them', () => {
  assert.equal(doiIn('JAMA. 2018;319(16):1723. doi:10.1001/jama.2018.3060.'), '10.1001/jama.2018.3060')
  assert.equal(doiIn('https://doi.org/10.1016/S0140-6736(10)60834-3)'), '10.1016/s0140-6736(10)60834-3')
  assert.equal(doiIn('https://www.tandfonline.com/doi/full/10.1080/13691830701234567?needAccess=true'), '10.1080/13691830701234567')
  assert.equal(doiIn('Version 10.4, page 12/13'), null)
  assert.deepEqual(addressesIn('See (https://en.wikipedia.org/wiki/Audit_(finance)), and https://a.org/x.'), ['https://en.wikipedia.org/wiki/Audit_(finance)', 'https://a.org/x'])
})

test('marks that ChatGPT sticks to an address are taken off before it is opened', () => {
  assert.deepEqual(addressesIn('https://www.digital.gov.au/files/standard_KC_UA.pdfdigital.gov.au+10digital.gov.au+10dta.gov.au+10'), ['https://www.digital.gov.au/files/standard_KC_UA.pdf'])
  assert.deepEqual(addressesIn('https://www.dewr.gov.au/about/202425-budgetdewr.gov.au+2dewr.gov.au+2.'), ['https://www.dewr.gov.au/about/202425-budget'])
  assert.deepEqual(addressesIn('https://example.org/c++11 and https://example.org/a.b+2'), ['https://example.org/c++11', 'https://example.org/a.b+2'])
  assert.equal(doiIn('https://doi.org/10.26099/7avy-fc29:contentReference[oaicite:3]{index=3}'), '10.26099/7avy-fc29')
})

test('a title is recognised in spite of line breaks, accents and one wrong word', () => {
  assert.equal(contains('Ayres I, Braithwaite J. Responsive Regula-tion: Transcending the Deregulation Debate. 1992', 'Responsive regulation: transcending the deregulation debate'), 1)
  assert.ok(contains('The Rule of Law and Automation of Official Decision-Making', 'The Rule of Law and Automation of Government Decision-Making') > 0.85)
  assert.ok(contains('The Rule of Law and Administrative Justice in the Welfare State', 'Laws for Machines and Machine-made Laws') < 0.5)
})

test('the closest passage is the one that shares most words', () => {
  const page = 'Our committee met twice. The system applies penalties before a person has looked at the case. Lunch was served at noon in the main hall.'
  const found = closest(page, 'the system applies harsh penalties before any person has seen the case')
  assert.ok(found!.text.includes('applies penalties before a person'))
  assert.ok(found!.score > 0.6)
  assert.equal(closest(page, 'of the and'), null)
})
