import type { Finding, Status } from '../lib/types.ts'
import { many } from '../lib/site.ts'

const HIGH = 52
const SHOWN: Status[] = ['missing', 'look', 'unchecked']

/** The whole report from its first page to its last, with a mark on every page where something is wrong. */
export function Strip({ findings, pages }: { findings: Finding[]; pages: number }) {
  const stacks = new Map<number, Status[]>()
  for (const status of SHOWN) for (const one of findings) if (one.status === status && one.page) stacks.set(one.page, [...(stacks.get(one.page) ?? []), status])
  const most = Math.max(1, ...[...stacks.values()].map(stack => stack.length)), unit = Math.min(10, HIGH / most)
  const worst = [...stacks].filter(([, stack]) => stack.some(status => status !== 'unchecked')).length
  return <figure className="strip small quiet">
    <svg viewBox={`0 0 ${pages} ${HIGH}`} preserveAspectRatio="none" role="img" aria-label={`Something is wrong or missing on ${many(worst, 'page')} of ${pages}.`}>
      {[...stacks].flatMap(([page, stack]) => stack.map((status, at) =>
        <rect key={`${page}-${at}`} className={status} x={page - 1 + 0.1} width={0.8} y={HIGH - (at + 1) * unit} height={unit * 0.86} />))}
    </svg>
    <figcaption><span>Page 1</span><span>Where the problems are</span><span>Page {pages}</span></figcaption>
  </figure>
}
