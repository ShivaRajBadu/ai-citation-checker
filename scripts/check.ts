// Checks a report from the command line. Usage: node scripts/check.ts <file> [--all] [--json <where>]
import { readFileSync, writeFileSync } from 'node:fs'
import { read } from '../lib/read/index.ts'
import { runChecks } from '../lib/run.ts'
import { shorten } from '../lib/text.ts'

const [file, ...options] = process.argv.slice(2)
if (!file) { console.error('Usage: npm run check -- <file.pdf or file.docx> [--all] [--json <where>]'); process.exit(1) }
const started = Date.now()
const doc = await read(new Uint8Array(readFileSync(file)))
console.log(`${doc.title || file}\n${doc.entries.length} sources, ${doc.links.length} links, ${doc.tables.length} tables`)
let last = 0
const { findings, silent } = await runChecks(doc, (_, done, all) => {
  if (Date.now() - last > 15_000) { last = Date.now(); console.log(`  ${done} of ${all}, ${Math.round((Date.now() - started) / 1000)}s`) }
})
const names = { missing: 'NOT FOUND', look: 'NEEDS A LOOK', unchecked: 'NOT CHECKED', found: 'FOUND' }
for (const status of ['missing', 'look', 'unchecked', 'found'] as const) {
  const own = findings.filter(one => one.status === status)
  console.log(`\n== ${names[status]}: ${own.length}`)
  if (status === 'missing' || status === 'look' || options.includes('--all'))
    for (const one of own) console.log(`[${one.kind}${one.label ? ' ' + one.label : ''}${one.page ? ', p' + one.page : ''}] ${shorten(one.text, 200)}\n    ${one.say}${one.evidence.map(item => `\n      ${shorten(item.say, 230)}${item.quote ? ` “${shorten(item.quote, 160)}”` : ''}`).join('')}`)
}
if (silent.length) console.log('\nDidn’t answer:', silent.join(', '))
console.log(`\n${Math.round((Date.now() - started) / 1000)} seconds`)
if (options.includes('--json')) writeFileSync(options[options.indexOf('--json') + 1], JSON.stringify(findings, null, 1))
process.exit(0)
