export const NAME = 'AI Citation Checker'
/** Where the code is, and where people can report a wrong result. */
export const CODE = 'https://github.com/ShivaRajBadu/ai-citation-checker'

/** The address people outside open, once there is one. Shared links use it. */
export const SITE = process.env.SITE_URL?.replace(/\/+$/, '') || ''

export const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
export const many = (count: number, one: string, more = `${one}s`) => `${count.toLocaleString('en-US')} ${count === 1 ? one : more}`
