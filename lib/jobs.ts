import { placer } from './places.ts'
import { read } from './read/index.ts'
import { ReadProblem } from './read/types.ts'
import { runChecks } from './run.ts'
import { fileOf, keepPaper, load, paperOf, update } from './store.ts'
import { squash } from './text.ts'
import type { Finding, Report } from './types.ts'

// Next reloads modules while developing. The running checks have to survive that.
const running: Set<string> = ((globalThis as { __checks?: Set<string> }).__checks ??= new Set())

const same = (finding: Finding) => `${finding.kind} ${squash(finding.text)}`

/** Starts a check, or picks one up again that was cut off when the program stopped. */
export function start(id: string) {
  if (running.has(id)) return
  running.add(id)
  run(id).catch(async problem => {
    if (!(problem instanceof ReadProblem)) console.error('The check stopped:', problem)
    await update(id, report => {
      report.state = 'failed'
      report.problem = problem instanceof ReadProblem ? problem.message : 'Something went wrong while checking this file. Try it once more.'
    }).catch(() => {})
  }).finally(() => running.delete(id))
}

/** Loads a report and carries on with it when its check isn't finished. */
export async function open(id: string): Promise<Report | null> {
  const report = await load(id)
  if (report && (report.state === 'reading' || report.state === 'checking')) start(id)
  return report?.state === 'done' && !report.placed ? markPlaces(id) : report
}

const marking = new Map<string, Promise<Report | null>>()
/** Reports that were checked before the pages were shown don't know yet where their findings stand. */
function markPlaces(id: string): Promise<Report | null> {
  const now = marking.get(id) ?? (async () => {
    const paper = await paperOf(id) ?? (await read(await fileOf(id))).paper
    if (paper) await keepPaper(id, paper)
    return update(id, report => { if (paper) report.findings = report.findings.map(placer(paper)); report.placed = true })
  })().catch(() => load(id)).finally(() => marking.delete(id))
  marking.set(id, now)
  return now
}

async function run(id: string) {
  const doc = await read(await fileOf(id))
  if (doc.paper) await keepPaper(id, doc.paper)
  // The words of a finding never change during a check, so each is looked for once.
  const find = doc.paper ? placer(doc.paper) : (one: Finding) => one, places = new Map<string, Finding>()
  const placed = (one: Finding) => { if (!places.has(one.id)) places.set(one.id, find(one)); return places.get(one.id)! }
  // Decisions stay with the words they were made about, also when the check runs again.
  const decided = new Map((await load(id))?.findings.filter(one => one.decision).map(one => [same(one), one.decision]))
  const keep = (report: Report, findings: Finding[]) => {
    for (const one of report.findings) if (one.decision) decided.set(same(one), one.decision)
    report.findings = findings.map(one => ({ ...placed(one), decision: decided.get(same(one)) }))
  }
  await update(id, report => { report.title = doc.title || report.title; report.pages = doc.pages; report.state = 'checking'; report.problem = undefined })
  let last = 0
  const { findings, silent } = await runChecks(doc, async (found, done, all) => {
    if (Date.now() - last < 700 && done < all) return
    last = Date.now()
    await update(id, report => { report.progress = { done, all }; keep(report, found) })
  })
  await update(id, report => { keep(report, findings); report.silent = silent; report.placed = true; report.state = 'done'; report.finished = new Date().toISOString() })
}

export const isRunning = (id: string) => running.has(id)
