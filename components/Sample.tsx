'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Status } from '../lib/types.ts'

// What the checker finds on the first page of examples/sample-report.pdf, in the places where it finds it.
const MARKS: [status: Status, x: number, y: number, width: number, height: number][] = [
  ['found', 0.158, 0.5113, 0.7106, 0.0139], ['found', 0.1185, 0.5318, 0.167, 0.0139], ['missing', 0.2042, 0.5514, 0.6091, 0.0139], ['missing', 0.1185, 0.5719, 0.1344, 0.0139],
  ['look', 0.1185, 0.6725, 0.3157, 0.0139], ['found', 0.6029, 0.8593, 0.0484, 0.0133], ['look', 0.8217, 0.8593, 0.0499, 0.0133],
]
const FLAGS: [status: Status, name: string, y: number][] = [['missing', 'Quote', 0.5584], ['look', 'AI', 0.6795], ['look', 'Total', 0.866]]

/** The sample report as it looks after a check, for somebody who has no report of their own here yet. */
export function Sample() {
  const router = useRouter()
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  async function open() {
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      const answer = await fetch('/api/reports/sample', { method: 'POST' }), result = await answer.json()
      if (!answer.ok) throw new Error(result.problem)
      router.push(`/r/${result.id}`)
    } catch (problem) {
      setBusy(false)
      setProblem(problem instanceof TypeError || !(problem as Error).message ? 'The sample didn’t open. Try again.' : (problem as Error).message)
    }
  }
  return <div className="sample">
    <button className="sheet" onClick={open} disabled={busy} aria-label="Check the sample report">
      {/* The picture comes from this computer and has the right size already. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sample-page.webp" alt="" width={1500} height={1941} />
      <span className="marks">{MARKS.map(([status, x, y, width, height]) => <span key={`${x} ${y}`} className={`mark on ${status}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }} />)}</span>
      {FLAGS.map(([status, name, y]) => <span key={name} className={`flag ${status}`} style={{ top: `calc(${y * 100}% - 12px)` }}>{name}</span>)}
    </button>
    <p>This sample has four mistakes on purpose, three of them on this page. <button className="plain" onClick={open} disabled={busy}>{busy ? 'Opening it…' : 'See what the checker finds'}</button></p>
    <p role="alert" className="problem">{problem}</p>
  </div>
}
