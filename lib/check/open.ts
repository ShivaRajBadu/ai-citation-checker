import { parse } from 'node-html-parser'
import { remember } from '../keep.ts'
import { Lane } from '../lane.ts'
import { linesIn } from '../read/pdf.ts'
import { join } from '../text.ts'
import { NotAllowed, type Page, visit } from './visit.ts'

/** What came of opening a link. "shut" means the site didn't let the checker in, which says nothing about the page. */
export type Opened = {
  state: 'open' | 'gone' | 'shut'
  url: string
  why: string
  title?: string
  text?: string
  /** A complete document, such as a PDF. A web page may only show a summary of one. */
  whole?: boolean
  /** The link was to a page inside a site, but it now leads to the site's front page. */
  front?: boolean
  copy?: { url: string; date: string }
  /** The Internet Archive didn't answer, so nobody knows whether it has a copy. */
  noArchive?: boolean
}

const all = new Lane(10, 0), archive = new Lane(2, 700)
const hosts = new Map<string, Lane>()
const MOST_TEXT = 1_500_000

export const open = (url: string) => remember('links', url, () => look(url), page => !page.noArchive)

async function look(url: string): Promise<Opened> {
  let host: string
  try { host = new URL(url).hostname } catch { return { state: 'gone', url, why: 'This isn’t a complete web address.' } }
  if (!hosts.has(host)) hosts.set(host, new Lane(2, 400))
  const first = await hosts.get(host)!.run(() => all.run(() => attempt(url)))
  if (first.state === 'open') return first
  const copy = await copyOf(url)
  return copy === null ? { ...first, noArchive: true } : copy ? { ...first, copy } : first
}

async function attempt(url: string): Promise<Opened> {
  let page: Page
  try {
    const started = Date.now()
    page = await visit(url).catch(async problem => {
      // A connection that breaks at once is worth a second try. A site that keeps everybody waiting isn't.
      if (problem instanceof NotAllowed || (problem as { code?: string }).code === 'ENOTFOUND' || Date.now() - started > 5000) throw problem
      return visit(url)
    })
  } catch (problem) {
    if (problem instanceof NotAllowed) return { state: 'shut', url, why: 'This address isn’t on the public internet, so it wasn’t opened.' }
    const code = (problem as { code?: string }).code ?? ''
    if (code === 'ENOTFOUND') return { state: 'gone', url, why: 'There’s no website at this address.' }
    if (/CERT|TLS|SSL|SELF_SIGNED/.test(code)) return { state: 'shut', url, why: 'The site’s security certificate isn’t valid.' }
    return { state: 'shut', url, why: 'The site didn’t answer in time.' }
  }
  const { status } = page
  if (status === 404 || status === 410) return { state: 'gone', url: page.url, why: `The page is gone (error ${status}).` }
  const read = await readPage(page).catch(() => ({ title: '', text: '', whole: false }))
  const shown = `${read.title} ${read.text.slice(0, 400)}`
  if (/just a moment|attention required|access denied|are you a robot|verify (that )?you are (a )?human|security check|unusual traffic|enable javascript and cookies|request (was )?blocked/i.test(shown) && read.text.length < 4000) {
    return { state: 'shut', url: page.url, why: 'The site blocks automatic visits.' }
  }
  if (status >= 400) return { state: 'shut', url: page.url, why: status === 401 || status === 403 || status === 429 ? 'The site blocks automatic visits.' : `The site answered with an error (${status}).` }
  if (/\b(page|file|article|content) (was |could |can(no|’|')t |can ?not )?(not )?(be )?(found|available)\b|\b404\b|no longer (exists|available)|doesn(’|')t exist/i.test(read.title) || /^\W*(404|page not found|not found)/i.test(read.text)) {
    return { state: 'gone', url: page.url, why: 'The site says this page doesn’t exist.' }
  }
  const from = new URL(url), to = new URL(page.url)
  const front = from.pathname.length > 12 && /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(to.pathname) && !to.search
  return { state: 'open', url: page.url, why: front ? 'The link now leads to the site’s front page.' : 'The link opens.', title: read.title, text: read.text.slice(0, MOST_TEXT), whole: read.whole && read.text.length <= MOST_TEXT, front }
}

async function readPage(page: Page): Promise<{ title: string; text: string; whole?: boolean }> {
  if (/pdf/.test(page.type) || page.body.subarray(0, 5).toString() === '%PDF-') {
    const lines = await linesIn(new Uint8Array(page.body))
    return { title: lines.slice(0, 6).map(line => line.text).join(' ').slice(0, 300), text: join(lines.map(line => line.text)), whole: !page.cut }
  }
  if (!/html|xml|text|json/.test(page.type) && page.type) return { title: '', text: '' }
  const charset = page.type.match(/charset=["']?([\w-]+)/)?.[1] ?? page.body.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  let html: string
  try { html = new TextDecoder(charset).decode(page.body) } catch { html = page.body.toString('utf8') }
  if (/^text\/plain/.test(page.type)) return { title: '', text: html, whole: !page.cut }
  const root = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: true, pre: true } })
  const meta = (name: string) => root.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content') ?? ''
  const title = [meta('citation_title'), root.querySelector('title')?.text, meta('og:title'), root.querySelector('h1')?.text]
    .map(text => text?.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ')
  for (const node of root.querySelectorAll('script, style, svg, template, noscript')) node.remove()
  return { title: title.slice(0, 600), text: (root.querySelector('body') ?? root).structuredText.replace(/<!doctype[^>]*>/i, '').replace(/\s+/g, ' ').trim() }
}

/** The Internet Archive's copy of a page. undefined when it never made one, null when the archive itself didn't answer. */
async function copyOf(url: string): Promise<Opened['copy'] | null> {
  try {
    const page = await archive.run(() => visit(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`, { accept: 'application/json', most: 200_000, time: 20_000 }))
    if (page.status !== 200) return null
    const shots = JSON.parse(page.body.toString()).archived_snapshots
    if (!shots) return null
    const found = shots.closest
    if (!found?.available || !/^2/.test(found.status)) return undefined
    const [, year, month, day] = found.timestamp.match(/^(\d{4})(\d\d)(\d\d)/)
    return { url: found.url.replace(/^http:/, 'https:'), date: `${year}-${month}-${day}` }
  } catch { return null }
}

/** Reads the archived copy of a page the checker wasn't let into. */
export const openCopy = (copy: { url: string }) => remember('copies', copy.url, async (): Promise<Opened> =>
  archive.run(() => attempt(copy.url.replace(/\/web\/(\d+)\//, '/web/$1id_/'))))
