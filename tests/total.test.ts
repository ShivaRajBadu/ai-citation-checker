import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTotals, figure } from '../lib/check/total.ts'

test('figures are read the way people write them', () => {
  const same: [string, number | null][] = [['1,234.5', 1234.5], ['(300)', -300], ['$2,100', 2100], ['45%', 45], ['1.234.567', 1234567], ['12,5', 12.5], ['1,250', 1250], ['–40', -40], ['A$166,000', 166000], ['n/a', null], ['2019–20', null], ['Total', null]]
  for (const [text, value] of same) assert.equal(figure(text)?.value ?? null, value, text)
})

const table = (rows: string[][]) => checkTotals({ rows })

test('a total that adds up is confirmed, one that doesn’t is shown with the sum', () => {
  const [right] = table([['', '2024'], ['North', '1,200'], ['South', '800'], ['Total', '2,000']])
  assert.equal(right.status, 'found')
  const [wrong] = table([['Region', 'Staff'], ['North', '1,200'], ['South', '800'], ['West', '150'], ['Total', '2,510']])
  assert.equal(wrong.status, 'look')
  assert.match(wrong.say, /add up to 2,150, not 2,510/)
  assert.match(wrong.evidence[0].say, /The difference is 360/)
})

test('rounding is not a mistake', () => {
  assert.equal(table([['A', '33.3%'], ['B', '33.3%'], ['C', '33.3%'], ['Total', '100%']])[0].status, 'found')
  assert.equal(table([['A', '1.4'], ['B', '2.4'], ['C', '3.4'], ['Total', '7.3']])[0].status, 'found')
  assert.equal(table([['A', '40%'], ['B', '35%'], ['C', '15%'], ['Total', '100%']])[0].status, 'look')
})

test('subtotals, minus figures and year headings don’t confuse it', () => {
  const rows = [['', '2023', '2024'], ['Rent', '100', '110'], ['Pay', '400', '420'], ['Subtotal', '500', '530'], ['Tax', '50', '60'], ['Refund', '(20)', '(10)'], ['Total', '530', '580']]
  assert.deepEqual(table(rows).map(one => one.status), ['found', 'found', 'found', 'found'])
})

test('columns that aren’t sums are left alone', () => {
  assert.deepEqual(table([['', 'Average age'], ['North', '41'], ['South', '44'], ['West', '39'], ['Total', '42']]), [])
  assert.deepEqual(table([['Item', 'Note'], ['A', 'x'], ['B', 'y'], ['Total', 'z']]), [])
})
