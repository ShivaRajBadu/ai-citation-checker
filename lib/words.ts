import type { Finding, Kind, Spot, Status, Words } from './types.ts'

export const STATUS: Record<Status, string> = { missing: 'Not found', look: 'Needs a look', unchecked: 'Couldn’t check', found: 'Confirmed' }
export const ORDER: Status[] = ['missing', 'look', 'unchecked', 'found']
const KIND: Record<Kind, string> = { source: 'Source', link: 'Link', quote: 'Quote', total: 'Total', trace: 'AI leftover' }
export const KINDS: Record<Kind, string> = { source: 'Sources', link: 'Links', quote: 'Quotes', total: 'Totals', trace: 'AI leftovers' }

/** "21, 22, 23, 40" becomes "21–23 and 40". */
function numbers(label: string): string {
  const runs: [number, number][] = []
  for (const number of label.split(', ').map(Number)) if (runs.at(-1)?.[1] === number - 1) runs.at(-1)![1] = number; else runs.push([number, number])
  return new Intl.ListFormat('en-GB').format(runs.flatMap(([from, to]) => (from === to ? [String(from)] : to - from === 1 ? [String(from), String(to)] : [`${from}–${to}`])))
}

/** What it is: "Source 37". */
export function nameOf({ kind, label }: Finding): string {
  if (!label) return KIND[kind]
  if (kind === 'trace') return `${KIND.trace} in ${/^\d/.test(label) ? 'source ' : ''}${label}`
  if (/^\d+(, \d+)+$/.test(label)) return `${KINDS[kind]} ${numbers(label)}`
  return `${KIND[kind]}${/^\d/.test(label) ? '' : ' in'} ${label}`
}

/** Where something is in the report: "Source 37, page 88". */
export const placeOf = (one: Finding) => `${nameOf(one)}${one.page ? `, page ${one.page}` : one.under ? `, under “${one.under}”` : ''}`

const tagOf = ({ kind, label }: Finding) => (kind === 'trace' ? 'AI' : (kind === 'source' && label?.match(/\d+/)?.[0]) || KIND[kind])

/** Every place in the report where a finding stands: the first one, the others that name the same source, and notes and quotes that are named together. */
export function placesOf(one: Finding): Place[] {
  const others = (one.also ?? []).map(({ label, at, words }) => ({ tag: label?.match(/\d+/)?.[0] ?? KIND[one.kind], at, words }))
  const named = one.evidence.map(({ say, at, words }) => ({ tag: say.match(/^(?:Source|Note) (\d+)/)?.[1] ?? KIND[one.kind], at, words }))
  return [{ tag: tagOf(one), at: one.at, words: one.words }, ...others, ...named].flatMap(({ tag, at, words }) => (at?.length ? [{ tag, at, words }] : []))
}
/** The tag is what fits on a flag: the number of a source, or what else it is. */
export type Place = { tag: string; at: Spot[]; words?: Words }

/** Something is wrong or missing here, and nobody has decided about it yet. */
export const isWaiting = (one: Finding) => (one.status === 'missing' || one.status === 'look') && !one.decision

export const count = (findings: Finding[], status: Status) => findings.filter(one => one.status === status).length

export const isWeb = (url?: string): url is string => /^https?:\/\//i.test(url ?? '')
export const isSearch = (url?: string) => !!url?.startsWith('https://duckduckgo.com/?q=')
/** What a link in the evidence is called. */
export const linkName = (url: string) => (isSearch(url) ? 'Search the web' : `Open ${hostOf(url)}`)
/** Outlook wraps links that are copied from an e-mail. Then the address inside is the one that matters. */
const hostOf = (url: string): string => {
  try {
    const { hostname, searchParams } = new URL(url), inner = hostname.endsWith('safelinks.protection.outlook.com') && searchParams.get('url')
    return inner ? hostOf(inner) : hostname.replace(/^www\./, '')
  } catch { return 'the page' }
}
