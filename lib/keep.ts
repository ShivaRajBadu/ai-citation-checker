import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Everything the checker keeps is in this one folder. */
export const DATA = process.env.DATA_DIR || join(process.cwd(), 'data')
const WEEK = 7 * 24 * 3600 * 1000

/** Written next to its place first and then moved, so a file is never half there. */
export async function save(path: string, content: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const draft = `${path}.${randomBytes(4).toString('hex')}`
  await writeFile(draft, content, { mode: 0o600 })
  await rename(draft, path)
}

const asking = new Map<string, Promise<unknown>>()

/** Remembers what a catalogue or a website answered for a week, so checking a corrected draft again is quick. */
export function remember<T>(kind: string, key: string, ask: () => Promise<T>, keep: (value: T) => boolean = () => true): Promise<T> {
  // Two checks that want the same page at the same moment share one visit.
  const both = `${kind} ${key}`, now = asking.get(both)
  if (now) return now as Promise<T>
  const answer = lookUp(kind, key, ask, keep).finally(() => asking.delete(both))
  asking.set(both, answer)
  return answer
}

async function lookUp<T>(kind: string, key: string, ask: () => Promise<T>, keep: (value: T) => boolean): Promise<T> {
  const path = join(DATA, 'cache', kind, createHash('sha256').update(key).digest('hex').slice(0, 32) + '.json')
  try {
    const kept = JSON.parse(await readFile(path, 'utf8')) as { at: number; value: T }
    if (Date.now() - kept.at < WEEK) return kept.value
  } catch { /* Not asked before. */ }
  const value = await ask()
  if (keep(value)) await save(path, JSON.stringify({ at: Date.now(), value })).catch(() => {})
  return value
}
