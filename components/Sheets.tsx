'use client'

import { useMemo } from 'react'
import type { Finding, Status } from '../lib/types.ts'
import { ORDER, placesOf } from '../lib/words.ts'

/** Every page of the report: its size, and a small drawing of its lines. */
export type Pages = [width: number, height: number, lines: string][]

const SAYS: Record<Status, string> = { missing: 'not found', look: 'to look at', unchecked: 'not checked', found: 'confirmed' }

/** The smaller the pages, the bolder the marks. Everything is measured in hundredths of a page's width. */
const SIZES = [
  { name: 'few', most: 4, mark: 2, flag: 5 }, { name: 'large', most: 9, mark: 2.2, flag: 6 }, { name: 'middle', most: 40, mark: 2.6, flag: 9 },
  { name: 'small', most: 110, mark: 3.4, flag: 12 }, { name: 'tiny', most: Infinity, mark: 5, flag: 17 },
]
const WIDE: Record<Status, number> = { missing: 1.9, look: 1.4, unchecked: 0.9, found: 0 }

/** The whole report laid out page by page, marked where something was checked. */
export function Sheets({ id, pages, findings, word, open }: { id: string; pages: Pages; findings: Finding[]; word: boolean; open: (page: number) => void }) {
  const on = useMemo(() => {
    const out = new Map<number, { status: Status; box: number[]; id: string }[]>()
    // The worst comes last, so that nothing covers it.
    for (const status of ORDER.toReversed()) for (const one of findings) if (one.status === status) for (const [page, ...box] of placesOf(one).flatMap(place => place.at)) {
      if (!out.has(page)) out.set(page, [])
      out.get(page)!.push({ status, box, id: one.id })
    }
    return out
  }, [findings])
  const size = SIZES.find(size => pages.length <= size.most)!
  return <ol className={`sheets ${size.name}`}>{pages.map(([width, height, lines], at) => {
    const page = at + 1, marks = on.get(page) ?? [], tall = height / width * 100, name = `${word ? 'Part' : 'Page'} ${page}`, view = `0 0 100 ${tall}`
    const says = ORDER.map(status => [new Set(marks.filter(one => one.status === status).map(one => one.id)).size, SAYS[status]] as const).filter(([number]) => number).map(([number, what]) => `${number} ${what}`).join(', ')
    return <li key={page}><button onClick={() => open(page)} aria-label={says ? `${name}: ${says}` : name} title={says ? `${name}: ${says}` : undefined}>
      <svg className="lines" viewBox={view} aria-hidden="true"><path d={lines} /></svg>
      {/* The real page covers the drawing as soon as it's there. It comes from this computer and has the right size already. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!word && <img src={`/api/reports/${id}/pages/${page}?size=${size.name === 'few' ? 'page' : size.name === 'large' ? 'cover' : 'mini'}`} alt="" loading="lazy" fetchPriority="low" onError={event => { event.currentTarget.hidden = true }} />}
      {marks.length > 0 && <svg className="ink" viewBox={view} aria-hidden="true">{marks.map(({ status, box: [x, y, wide, high] }, index) => {
        const own = Math.max(high * tall, status === 'found' ? size.mark * 0.6 : size.mark)
        return <rect key={index} className={status} x={x * 100} y={(y + high / 2) * tall - own / 2} width={Math.max(wide * 100, 3)} height={own} />
      })}</svg>}
      {marks.some(one => one.status !== 'found') && <svg className="flags" viewBox={view} aria-hidden="true">{marks.filter(one => one.status !== 'found').map(({ status, box: [, y, , high] }, index) =>
        <rect key={index} className={status} x={99} y={(y + high / 2) * tall - size.flag / 2} width={size.flag * WIDE[status]} height={size.flag} />)}</svg>}
    </button><span aria-hidden="true">{page}</span></li>
  })}</ol>
}
