import { lookup as resolve } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

// A report can hold any address, also one that points into the company's own network. Those are never opened.
const inside = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) inside.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32],
  ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) inside.addSubnet(net, bits, 'ipv6')

export const isInside = (address: string) => {
  const kind = isIP(address)
  // An IPv4 address written as IPv6 is refused outright. A rule for that range would match every ordinary address too.
  return !kind || /^(0{0,4}:){1,5}(0{1,4}:)?ffff:/i.test(address) || inside.check(address, kind === 6 ? 'ipv6' : 'ipv4')
}

export class NotAllowed extends Error {}

/** Checks the address the connection really goes to, so a name can't change its mind between the check and the visit. */
const guarded: LookupFunction = (host, options, done) => {
  resolve(host, { ...options, all: true }, (problem, found) => {
    if (problem) return done(problem, '', 0)
    const list = Array.isArray(found) ? found : [found]
    if (!list.length || list.some(one => isInside(one.address))) return done(new NotAllowed('inside address'), '', 0)
    if (options.all) (done as unknown as (problem: null, found: typeof list) => void)(null, list)
    else done(null, list[0].address, list[0].family)
  })
}

export type Page = { status: number; url: string; type: string; body: Buffer; cut: boolean; hops: number }
type Options = { accept?: string; most?: number; time?: number; hops?: number }

const MOST_PDF = 30 * 1024 * 1024
// Says who is asking, so that the owner of a site can look it up.
const AGENT = 'Mozilla/5.0 (compatible; AICitationChecker/0.1; +https://github.com/ShivaRajBadu/ai-citation-checker)'

/** Fetches one address, following a few redirects. Stops at a size and a time limit. */
export async function visit(address: string, { accept = 'text/html,application/pdf;q=0.9,*/*;q=0.8', most = 6 * 1024 * 1024, time = 45_000, hops = 6 }: Options = {}): Promise<Page> {
  let url = new URL(address)
  const until = Date.now() + time
  for (let hop = 0; ; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.username || (url.port && !['80', '443', '8080', '8443'].includes(url.port))) throw new NotAllowed('address')
    const host = url.hostname.replace(/^\[|\]$/g, '')
    if (isIP(host) && isInside(host)) throw new NotAllowed('inside address')
    const page = await once(url, accept, most, Math.max(1000, until - Date.now()))
    if (page.next === null) return { status: page.status, url: url.href, type: page.type, body: page.body, cut: page.cut, hops: hop }
    if (hop >= hops) throw new Error('too many redirects')
    url = new URL(page.next, url)
  }
}

function once(url: URL, accept: string, most: number, time: number) {
  return new Promise<{ status: number; type: string; body: Buffer; cut: boolean; next: string | null }>((done, fail) => {
    const request = (url.protocol === 'https:' ? https : http).request(url, {
      lookup: guarded, signal: AbortSignal.timeout(time), maxHeaderSize: 64 * 1024,
      headers: { 'user-agent': AGENT, accept, 'accept-language': 'en;q=0.9,*;q=0.5', 'accept-encoding': 'gzip, deflate, br' },
    }, answer => {
      const status = answer.statusCode ?? 0
      if ([301, 302, 303, 307, 308].includes(status) && answer.headers.location) {
        answer.resume()
        clearTimeout(slow)
        return done({ status, type: '', body: Buffer.alloc(0), cut: false, next: answer.headers.location })
      }
      clearTimeout(slow)
      // A report in PDF form is of no use without its end, so those may be bigger than a web page.
      const type = String(answer.headers['content-type'] ?? '').toLowerCase(), limit = /pdf/.test(type) ? Math.max(most, MOST_PDF) : most
      const packed = String(answer.headers['content-encoding'] ?? '').toLowerCase()
      const open = packed === 'gzip' ? createGunzip() : packed === 'br' ? createBrotliDecompress() : packed === 'deflate' ? createInflate() : null
      const stream = open ? answer.pipe(open) : answer
      const parts: Buffer[] = []
      let size = 0
      const finish = (cut: boolean) => done({ status, type, body: Buffer.concat(parts), cut, next: null })
      stream.on('data', (part: Buffer) => {
        size += part.length
        if (size > limit) { finish(true); request.destroy(); return }
        parts.push(part)
      })
      stream.on('end', () => finish(false))
      stream.on('error', problem => (size ? finish(true) : fail(problem)))
      answer.on('error', problem => (size ? finish(true) : fail(problem)))
    })
    const slow = setTimeout(() => request.destroy(new Error('no answer')), Math.min(time, 20_000))
    request.on('error', problem => { clearTimeout(slow); fail(problem) })
    request.end()
  })
}
