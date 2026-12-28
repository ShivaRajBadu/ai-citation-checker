import type { Finding, Kind, Status } from './types.ts'

export const STATUS: Record<Status, string> = { missing: 'Not found', look: 'Needs a look', unchecked: 'Couldn’t check', found: 'Confirmed' }
export const ORDER: Status[] = ['missing', 'look', 'unchecked', 'found']
const KIND: Record<Kind, string> = { source: 'Source', link: 'Link', quote: 'Quote', total: 'Total', trace: 'AI leftover' }

/** Where something is in the report: "Source 37, page 88". */
export const placeOf = (one: Finding) =>
  `${KIND[one.kind]}${one.label ? (one.kind === 'trace' ? ` in ${/^\d/.test(one.label) ? 'source ' : ''}${one.label}` : `${/^\d/.test(one.label) ? '' : ' in'} ${one.label}`) : ''}${one.page ? `, page ${one.page}` : one.under ? `, under “${one.under}”` : ''}`

/** Something is wrong or missing here, and nobody has decided about it yet. */
export const isWaiting = (one: Finding) => (one.status === 'missing' || one.status === 'look') && !one.decision

export const count = (findings: Finding[], status: Status) => findings.filter(one => one.status === status).length

export const isWeb = (url?: string): url is string => /^https?:\/\//i.test(url ?? '')
/** What a link in the evidence is called. */
export const linkName = (url: string) => (url.startsWith('https://duckduckgo.com/?q=') ? 'Search the web' : `Open ${hostOf(url)}`)
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'the page' } }
