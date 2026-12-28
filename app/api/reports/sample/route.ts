import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { start } from '../../../../lib/jobs.ts'
import { create } from '../../../../lib/store.ts'

/** Checks the sample that comes with the program, for a first look without a report of one's own. */
export async function POST() {
  const data = await readFile(join(process.cwd(), 'examples/sample-report.pdf')).catch(() => null)
  if (!data) return Response.json({ problem: 'The sample report isn’t here. Choose a file of your own instead.' }, { status: 404 })
  const report = await create('sample-report.pdf', 'pdf', new Uint8Array(data))
  start(report.id)
  return Response.json({ id: report.id }, { status: 201 })
}
