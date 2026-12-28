// A raised footnote number is kept in the text between two characters nobody types, so it can't be mistaken for a figure.
export const OPEN = '\uE000'
export const CLOSE = '\uE001'
export const MARK = /\uE000([^\uE001]+)\uE001/g

export const mark = (label: string) => OPEN + label + CLOSE
export const unmark = (text: string) => text.replace(MARK, '').replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()

/** Letters and digits only. Line breaks, hyphens and odd spacing in a PDF can't hide a match then. */
export const squash = (text: string) => text.normalize('NFKD').toLowerCase().replaceAll('&', ' and ').replace(/[^\p{L}\p{N}]+/gu, '')

export const words = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replaceAll('&', ' and ').match(/[\p{L}\p{N}]+/gu) ?? []

/** The years in a text. A list with two works by one author from one year calls them 2017a and 2017b. "The 1990s" is no year. */
export const yearsIn = (text: string) => [...text.matchAll(/\b((?:1[89]|20)\d{2})[a-rt-z]?\b/g)].map(([, year]) => Number(year))

/** How much of `title` appears in `text`, in order: 1 is all of it, word for word. */
export function contains(text: string, title: string): number {
  const wanted = squash(title)
  if (!wanted) return 0
  if (squash(text).includes(wanted)) return 1
  const a = words(title), b = words(text)
  if (!a.length || !b.length) return 0
  let row = new Array<number>(b.length + 1).fill(0)
  for (const word of a) {
    const next = [0]
    for (let at = 0; at < b.length; at++) next.push(word === b[at] ? row[at] + 1 : Math.max(row[at + 1], next[at]))
    row = next
  }
  return row[b.length] / a.length
}

/** The stretch of `text` that shares most words with `wanted`, for showing what a source says instead. */
export function closest(text: string, wanted: string): { text: string; score: number } | null {
  const want = new Set(words(wanted).filter(word => word.length > 3))
  if (want.size < 3) return null
  const parts = text.match(/\S+/g) ?? []
  const keys = parts.map(part => words(part)[0] ?? '')
  const span = Math.min(parts.length, Math.max(12, Math.round(words(wanted).length * 1.3)))
  const counts = new Map<string, number>()
  let kinds = 0, best = 0, start = 0
  for (let at = 0; at < parts.length; at++) {
    if (want.has(keys[at])) {
      const now = (counts.get(keys[at]) ?? 0) + 1
      counts.set(keys[at], now)
      if (now === 1) kinds++
    }
    const gone = keys[at - span]
    if (gone && want.has(gone)) {
      const now = counts.get(gone)! - 1
      counts.set(gone, now)
      if (now === 0) kinds--
    }
    if (kinds > best) { best = kinds; start = Math.max(0, at - span + 1) }
  }
  const score = best / want.size
  return score > 0 ? { text: parts.slice(start, start + span).join(' '), score } : null
}

/** Joins the lines of one entry or paragraph: mends words cut by a hyphen and web addresses cut by a line break. */
export function join(lines: string[]): string {
  let out = ''
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (!out) { out = line; continue }
    const last = out.slice(out.lastIndexOf(' ') + 1)
    const first = line.split(' ', 1)[0]
    // Between < and > an address runs on until its end, and its hyphens are its own.
    if (/<https?:\/\/[^\s<>]*$/i.test(last) && /^[\w\-./%?=&#+~:,;()@!$'*]+>?[.,;)]*$/.test(first)) { out += line; continue }
    // An address that is one letter too long for its line leaves that letter alone on the next one.
    if (/https?:\/\/\S*$|^(www|doi)\.\S+$/i.test(last) && (goesOn(last, first) || (first === line && /^[a-z0-9]{1,12}$/.test(line) && !/[),;.]$/.test(last)))) out += line
    else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line
    else out += ' ' + line
  }
  return out.replace(/\s{2,}/g, ' ').trim()
}

/** Is `next` the rest of the web address that ends one line? */
function goesOn(address: string, following: string) {
  const next = following.replace(/>?[.,;)]*$/, '') || following
  if (/[),;]$|>/.test(address) || !/^[\w\-./%?=&#+~:,;()@!$']+$/.test(next)) return false
  if (/[/\-_=?&%.#]$/.test(address)) return !/^(accessed|retrieved|available|and|the)\b/i.test(next)
  return /[/_=%&]|\d.*[-_]|\.(pdf|html?|aspx?|php)\b/i.test(next) || /^[a-z0-9]+(-[a-z0-9]+)+/.test(next)
}

const DOI = /\b10\.\d{4,9}\/[^\s"<>\uE000-\uE001]+/i

/** The DOI in a piece of text or a web address, without the punctuation that follows it. */
export function doiIn(text: string): string | null {
  let found = decode(text).match(DOI)?.[0]
  if (!found) return null
  found = bare(found).replace(/[?#].*$/, '').replace(/\/(full|abstract|pdf|epdf|meta)$/i, '').replace(/[.,;:'’”]+$/, '')
  while (/[)\]]$/.test(found) && count(found, /[)\]]/g) > count(found, /[([]/g)) found = found.slice(0, -1).replace(/[.,;:]+$/, '')
  return found.toLowerCase()
}

/** ChatGPT's marks can be stuck to the end of an address: "…/report.pdfexample.org+2example.org+2". Without them it may well open. */
export function bare(url: string): string {
  const clean = url.replace(/:?contentReference\[.*$/i, ''), tail = clean.match(/(?:[a-z0-9-]+\.)+[a-z]{2,6}\+\d{1,2}(?:(?:[a-z0-9-]+\.)+[a-z]{2,6}\+\d{1,2})*$/i)
  if (!tail) return clean
  const [first, ...others] = tail[0].split(/\+\d{1,2}/).filter(Boolean)
  const site = [clean.match(/^https?:\/\/(?:www\.)?([^/]+)/i)?.[1] ?? '', ...others].find(name => name && first.toLowerCase().endsWith(name.toLowerCase()))
  return site ? clean.slice(0, clean.length - tail[0].length + first.length - site.length) : clean
}

/** Every web address in a piece of text. */
export function addressesIn(text: string): string[] {
  return [...text.matchAll(/https?:\/\/[^\s<>"“”\uE000\uE001]+/gi)].map(([found]) => {
    let url = bare(found.replace(/[.,;:'’!?]+$/, '')).replace(/[.,;:'’!?]+$/, '')
    while (/[)\]}]$/.test(url) && count(url, /[)\]}]/g) > count(url, /[([{]/g)) url = url.slice(0, -1).replace(/[.,;:]+$/, '')
    return url
  })
}

const count = (text: string, what: RegExp) => text.match(what)?.length ?? 0

function decode(text: string) {
  try { return decodeURIComponent(text) } catch { return text }
}

export const shorten = (text: string, most: number) =>
  text.length <= most ? text : text.slice(0, most).replace(/\s+\S*$/, '') + '…'
