'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import type { Block } from '../lib/read/types.ts'
import type { Finding, Spot } from '../lib/types.ts'
import { nameOf, ORDER, type Place, placesOf, STATUS } from '../lib/words.ts'
import type { Pages } from './Sheets.tsx'

type Blocks = (Block & { page: number })[]
type Props = {
  id: string; pages: Pages; blocks?: Blocks; number: number; findings: Finding[]; current?: Finding
  /** What to bring into view: usually where the current finding stands. */
  focus?: Spot[]; large: boolean; pick: (one: Finding, focus?: Spot[]) => void; zoom: () => void
}
/** One place on this page. */
type Stand = Place & { one: Finding; key: string; here: Spot[] }

const FLAG = 24

/** One page as it is in the file, with everything that was checked on it marked like with a highlighter. */
export function PageView({ id, pages, blocks, number, findings, current, focus, large, pick, zoom }: Props) {
  const box = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), last = useRef(0)
  const [tops, setTops] = useState<Record<string, number>>({}), [drawn, setDrawn] = useState(0), [failed, setFailed] = useState(0)
  const [width, height, lines] = pages[number - 1], tall = height / width
  // What matters most comes last, so that it covers the others: an AI leftover inside a source, and the finding that is open.
  const weight = (one: Finding) => (one === current ? 9 : one.kind === 'trace' ? 8 : -ORDER.indexOf(one.status))
  const stands = findings.flatMap(one => placesOf(one).map((place, index): Stand => ({ ...place, one, key: `${one.id}-${index}`, here: place.at.filter(spot => spot[0] === number) }))).filter(stand => stand.here.length).sort((one, two) => weight(one.one) - weight(two.one))
  const flags = stands.filter(({ one }) => one.status !== 'found' || one === current)
  const aim = stands.find(stand => stand.one === current && stand.at === focus) ?? (focus ? undefined : stands.find(stand => stand.one === current))

  // Flags that would lie on top of each other move apart.
  useLayoutEffect(() => {
    const place = () => {
      const page = sheet.current
      if (!page) return
      const middle = ({ key, here: [spot] }: Stand) => {
        const mark = blocks && page.querySelector<HTMLElement>(`[data-key="${key}"]`)
        return mark ? mark.getBoundingClientRect().top - page.getBoundingClientRect().top + 11 : (spot[2] + spot[4] / 2) * page.offsetHeight
      }
      const next: Record<string, number> = {}, order = flags.map(stand => [stand.key, middle(stand)] as const).sort((one, two) => one[1] - two[1])
      let free = 0, foot = page.offsetHeight
      for (const [key, at] of order) { next[key] = Math.max(at - FLAG / 2, free); free = next[key] + FLAG + 2 }
      // At the foot of the page there's no room further down, so there they move up.
      for (const [key] of order.reverse()) { next[key] = Math.min(next[key], foot - FLAG); foot = next[key] - 2 }
      setTops(next)
    }
    place()
    const watch = new ResizeObserver(place)
    if (sheet.current) watch.observe(sheet.current)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [number, large, blocks, findings, current?.id])

  useLayoutEffect(() => {
    const view = box.current, page = sheet.current
    if (!view || !page) return
    const mark = blocks && aim && page.querySelector<HTMLElement>(`[data-key="${aim.key}"]`), spot = aim?.here[0]
    const top = mark ? page.offsetTop + mark.offsetTop - view.clientHeight * 0.36 : spot ? page.offsetTop + spot[2] * page.offsetHeight - view.clientHeight * 0.36 : 0
    // Where the words are wider than the view, they're shown from their start.
    const from = Math.min(...aim?.here.map(one => one[1]) ?? [0]), to = Math.max(...aim?.here.map(one => one[1] + one[3]) ?? [0])
    const left = page.offsetLeft + (spot ? Math.min((from + to) / 2 * page.offsetWidth - view.clientWidth / 2, from * page.offsetWidth - 16) : 0)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    view.scrollTo({ top, left, behavior: last.current === number && !calm ? 'smooth' : 'instant' })
    last.current = number
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [number, large, current?.id, focus])

  const at = ([, x, y, wide, high]: Spot) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${wide * 100}%`, height: `${high * 100}%` })
  return <div className={`view${large ? ' large' : ''}`} ref={box} tabIndex={-1}>
    <div className={`sheet${blocks ? ' word' : ''}`} ref={sheet} style={blocks ? undefined : { aspectRatio: `${width} / ${height}` }}>
      {blocks ? <Text blocks={blocks} number={number} stands={stands} current={current} pick={pick} /> : <>
        {drawn !== number && <svg className="lines" viewBox={`0 0 100 ${tall * 100}`} aria-hidden="true"><path d={lines} /></svg>}
        {failed === number ? <p className="failed">This page couldn’t be drawn. The marks show where the lines are.</p>
          // The picture comes from this computer and has the right size already.
          // eslint-disable-next-line @next/next/no-img-element
          : <img key={number} src={`/api/reports/${id}/pages/${number}`} alt={`Page ${number} of the report`} fetchPriority="high" onLoad={() => setDrawn(number)} onError={() => setFailed(number)} onClick={zoom} />}
        <div className="marks" aria-hidden="true">{stands.flatMap(stand => stand.here.map((spot, index) => <button key={`${stand.key} ${index}`} className={`mark ${stand.one.status}${stand.one === current ? ' on' : ''}`} tabIndex={-1}
          style={{ ...at(spot), animationDelay: `${index * 70}ms` }} onClick={() => pick(stand.one, stand.at)} />))}</div>
      </>}
      {flags.map(({ one, key, tag, at }) => tops[key] !== undefined && <button key={key} className={`flag ${one.status}${one === current ? ' on' : ''}`} style={{ top: tops[key] }} onClick={() => pick(one, at)}
        aria-label={`${/^\d/.test(tag) ? `Source ${tag}` : nameOf(one)}: ${STATUS[one.status]}`} aria-current={one === current || undefined}>{tag}</button>)}
    </div>
  </div>
}

/** A Word file has no picture of its pages, so its text is set here. */
function Text({ blocks, number, stands, current, pick }: { blocks: Blocks; number: number; stands: Stand[]; current?: Finding; pick: Props['pick'] }) {
  return blocks.map((block, at) => {
    if (block.page !== number) return null
    // Whose each letter is. Later ones cover earlier ones, like the marks on a picture.
    const owner: (Stand | undefined)[] = Array.from({ length: block.text.length })
    for (const stand of stands) for (const [index, from, to] of stand.words ?? []) if (index === at) owner.fill(stand, from, to)
    const marked = (from: number, to: number) => {
      const out: React.ReactNode[] = []
      for (let start = from, end = from; start < to; start = end) {
        const stand = owner[start]
        while (end < to && owner[end] === stand) end++
        const text = <Raised key={start} text={block.text.slice(start, end)} />
        out.push(stand ? <mark key={start} data-key={stand.key} className={`${stand.one.status}${stand.one === current ? ' on' : ''}`} onClick={() => pick(stand.one, stand.at)}>{text}</mark> : text)
      }
      return out
    }
    if (block.tag === 'row') {
      let start = 0
      return <p key={at} className="row">{block.cells!.map((cell, index) => { const from = start; if (cell) start += cell.length + 1; return <span key={index}>{marked(from, from + cell.length)}</span> })}</p>
    }
    const all = marked(0, block.text.length)
    return block.tag === 'h' ? <p key={at} className={`head h${Math.min(block.level ?? 1, 4)}`}>{all}</p>
      : <p key={at} className={block.tag}>{block.label && <span className="label">{block.label}{block.tag === 'li' ? '.' : ''}</span>}{all}</p>
  })
}

/** Numbers of notes are kept between two private characters. Here they're raised again. */
const Raised = ({ text }: { text: string }) => text.split(/\uE000([^\uE001]*)\uE001/).map((part, at) => (at % 2 ? <sup key={at}>{part.replace(/^\D+/, '')}</sup> : part))
