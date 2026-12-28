import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DATA, save } from './keep.ts'
import type { Paper } from './read/types.ts'
import type { Report, Status } from './types.ts'
import { isWaiting, placesOf } from './words.ts'

const REPORTS = join(DATA, 'reports'), SHARES = join(DATA, 'shares')
const isId = (id: string) => /^[\w-]{12}$/.test(id)
const isToken = (token: string) => /^[\w-]{22}$/.test(token)
const place = (id: string) => { if (!isId(id)) throw new Error('bad id'); return join(REPORTS, id) }
export const folderOf = place
const shareFile = (token: string) => join(SHARES, createHash('sha256').update(token).digest('hex'))

export async function create(name: string, kind: Report['kind'], data: Uint8Array): Promise<Report> {
  const report: Report = {
    id: randomBytes(9).toString('base64url'), title: name.replace(/\.(pdf|docx)$/i, ''), file: name, kind, size: data.length,
    at: new Date().toISOString(), state: 'reading', progress: { done: 0, all: 0 }, findings: [], silent: [],
  }
  await save(join(place(report.id), 'file'), data)
  await save(join(place(report.id), 'report.json'), JSON.stringify(report))
  return report
}

export async function load(id: string): Promise<Report | null> {
  if (!isId(id)) return null
  try { return JSON.parse(await readFile(join(place(id), 'report.json'), 'utf8')) } catch { return null }
}

export const fileOf = async (id: string) => new Uint8Array(await readFile(join(place(id), 'file')))

export const keepPaper = (id: string, paper: Paper) => save(join(place(id), 'paper.json'), JSON.stringify(paper))
export async function paperOf(id: string): Promise<Paper | null> {
  if (!isId(id)) return null
  try { return JSON.parse(await readFile(join(place(id), 'paper.json'), 'utf8')) } catch { return null }
}

/** Where the flags go along the edge of a cover: 0 is the top of the first page and 1 the foot of the last one. The worst one covers the others. */
export function flagsOf({ findings, pages = 1 }: Report): [at: number, status: Status][] {
  const worst = new Map<number, Status>(), all = findings.map(one => ({ one, places: placesOf(one).map(({ at: [[page, , y]] }) => ({ page, y })) }))
  const last = Math.max(pages, ...all.flatMap(({ places }) => places.map(place => place.page)))
  for (const status of ['unchecked', 'look', 'missing'] as const) for (const { one, places } of all) if (one.status === status) {
    for (const { page, y } of places.length ? places : one.page ? [{ page: one.page, y: 0.5 }] : []) worst.set(Math.round((page - 1 + y) / last * 70) / 70, status)
  }
  return [...worst].sort((one, two) => one[0] - two[0])
}

type Listed = Omit<Report, 'findings'> & { open: number; edge: ReturnType<typeof flagsOf> }
/** Every report, newest first, without the long lists inside. */
export async function list(): Promise<Listed[]> {
  await mkdir(REPORTS, { recursive: true, mode: 0o700 })
  const all = await Promise.all((await readdir(REPORTS)).filter(isId).map(load))
  return all.filter(report => report !== null).sort((one, two) => two.at.localeCompare(one.at))
    .map(report => { const { findings, ...rest } = report; return { ...rest, open: findings.filter(isWaiting).length, edge: flagsOf(report) } })
}

const queues = new Map<string, Promise<unknown>>()

/** Changes a report one step at a time, so a decision made during a check is never lost. */
export function update(id: string, change: (report: Report) => void): Promise<Report | null> {
  const next = (queues.get(id) ?? Promise.resolve()).then(async () => {
    const report = await load(id)
    if (!report) return null
    change(report)
    await save(join(place(id), 'report.json'), JSON.stringify(report))
    return report
  })
  const settled = next.catch(() => {})
  queues.set(id, settled)
  settled.then(() => { if (queues.get(id) === settled) queues.delete(id) })
  return next
}

export async function share(id: string, on: boolean): Promise<string | null> {
  let before: string | undefined
  const token = on ? randomBytes(16).toString('base64url') : undefined
  const report = await update(id, report => { before = report.share; if (!(on && before)) report.share = token })
  if (!report) return null
  if (on && !before) await save(shareFile(report.share!), id)
  if (!on && before) await rm(shareFile(before), { force: true })
  return report.share ?? null
}

export async function byToken(token: string): Promise<Report | null> {
  if (!isToken(token)) return null
  try {
    const report = await load((await readFile(shareFile(token), 'utf8')).trim())
    return report?.share === token ? report : null
  } catch { return null }
}

/** Removes the file, the results and the share link. */
export async function remove(id: string) {
  if (!isId(id)) return
  const report = await load(id)
  if (report?.share) await rm(shareFile(report.share), { force: true })
  await rm(place(id), { recursive: true, force: true })
}
