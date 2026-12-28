import type { Table } from '../read/types.ts'
import type { Finding } from '../types.ts'

type Cell = { value: number; step: number; percent: boolean } | null

/** Reads a figure as people write it in tables: 1,234.5  (300)  $2.1m  45% */
export function figure(text: string): Cell {
  const clean = text.replace(/[\s*†‡]+/g, '').replace(/−|–/g, '-')
  const found = clean.match(/^\(?([-+]?)(?:[$€£¥₹]|[A-Z]{1,3}\$|[A-Z]{3})?\(?([-+]?)(\d{1,3}(?:[,.’']\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\)?(%|bn|m|k|million|billion)?\)?$/i)
  if (!found) return null
  let digits = found[3].replace(/[’']/g, '')
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'))
  const thousands = last >= 0 && digits.length - last === 4 && (digits.match(/[,.]/g)!.length > 1 || digits[last] === ',')
  digits = thousands ? digits.replace(/[,.]/g, '') : last >= 0 ? digits.slice(0, last).replace(/[,.]/g, '') + '.' + digits.slice(last + 1) : digits
  const minus = found[1] === '-' || found[2] === '-' || /^\(.*\)/.test(clean)
  return { value: Number(digits) * (minus ? -1 : 1), step: 10 ** -(digits.split('.')[1]?.length ?? 0), percent: found[4] === '%' }
}

const TOTAL = /^(?:grand |overall |net )?(?:sub-?\s?)?totals?\b(?! (?:addressable|cost of|number of|factor|quality|return))/i
const SUB = /^(sub-?\s?total)/i
const near = (one: number, two: number, slack: number) => Math.abs(one - two) <= slack + 1e-9
const show = (value: number, step: number) => value.toLocaleString('en-US', { minimumFractionDigits: Math.round(-Math.log10(step)), maximumFractionDigits: Math.round(-Math.log10(step)) })

/** Adds up every column that ends in a total. Rounding never counts as a mistake. */
export function checkTotals(table: Table): Omit<Finding, 'id'>[] {
  const out: Omit<Finding, 'id'>[] = []
  const rows = table.rows.map(cells => ({ name: cells.find(cell => /\p{L}/u.test(cell) && !figure(cell))?.trim() ?? '', cells, figures: cells.map(figure) }))
  let start = 0
  rows.forEach((row, at) => {
    if (!TOTAL.test(row.name)) return
    for (let column = 0; column < row.cells.length; column++) {
      const total = row.figures[column]
      if (!total) continue
      const above = rows.slice(0, at).map((one, index) => ({ ...one, index, own: one.figures[column] })).filter(one => one.own && one.own.percent === total.percent)
      const body = above.filter(one => !TOTAL.test(one.name) && !isHeading(one.cells))
      const since = body.filter(one => one.index >= start), subs = above.filter(one => SUB.test(one.name) || TOTAL.test(one.name))
      const sums = [since, body, subs].filter(group => group.length >= 2).map(group => ({ group, sum: group.reduce((sum, one) => sum + one.own!.value, 0), slack: group.reduce((sum, one) => sum + one.own!.step / 2, 0) + total.step / 2 }))
      if (!sums.length) continue
      const text = `${row.name}${heading(rows, column) ? `, ${heading(rows, column)}` : ''}: ${row.cells[column]}`
      const base = { kind: 'total' as const, text, page: table.page, under: table.under }
      const right = sums.find(({ sum, slack }) => near(sum, total.value, slack) || near(Math.abs(sum), Math.abs(total.value), slack))
      if (right) { out.push({ ...base, status: 'found', say: `The ${right.group.length} figures above it add up.`, evidence: [] }); continue }
      const { group, sum } = sums[0], step = Math.min(total.step, ...group.map(one => one.own!.step))
      // A sum that's nowhere near usually means the table holds something else: averages, rates or people counted twice.
      if (total.percent || Math.abs(sum - total.value) > Math.abs(total.value) * 0.6) {
        if (!total.percent || !near(total.value, 100, 0.5)) continue
      }
      out.push({
        ...base, status: 'look', say: `The figures above it add up to ${show(sum, step)}${total.percent ? '%' : ''}, not ${row.cells[column].trim()}.`,
        evidence: [{ say: `${group.map(one => `${one.name || 'Row'} ${one.cells[column].trim()}`).join(' + ')} = ${show(sum, step)}${total.percent ? '%' : ''}. The difference is ${show(Math.abs(sum - total.value), step)}${total.percent ? ' points' : ''}.`, sum: {
          rows: group.map((one): [string, string] => [one.name || 'Row', one.cells[column].trim()]), all: `${show(sum, step)}${total.percent ? '%' : ''}`,
          said: row.cells[column].trim(), off: `${show(Math.abs(sum - total.value), step)}${total.percent ? ' points' : ''}`,
        } }],
      })
    }
    start = at + 1
  })
  return out
}

/** A row of years, like "Region 2023 2024", is a heading and not something to add up. */
function isHeading(cells: string[]) {
  const figures = cells.filter(figure)
  return figures.length > 0 && figures.every(cell => /^(19|20)\d{2}$/.test(cell.trim()))
}
const heading = (rows: { cells: string[]; figures: Cell[] }[], column: number) =>
  rows.slice(0, 3).map(row => row.cells[column]?.trim() ?? '').find(cell => cell && (/\p{L}/u.test(cell) || /^(19|20)\d{2}$/.test(cell)))
