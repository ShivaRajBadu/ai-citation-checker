'use client'

import { useState } from 'react'
import type { Status } from '../lib/types.ts'

type Props = { id: string; title: string; kind: 'pdf' | 'docx'; edge: [at: number, status: Status][] }

/** A report as it lies on the table: its real first page, with a flag along the edge wherever something is wrong. */
export function Cover({ id, title, kind, edge }: Props) {
  const [plain, setPlain] = useState(kind === 'docx')
  return <span className="cover">
    {plain ? <span className="titled"><span>{title}</span></span>
      // The picture comes from this computer and has the right size already.
      // eslint-disable-next-line @next/next/no-img-element
      : <img src={`/api/reports/${id}/pages/1?size=cover`} alt="" onError={() => setPlain(true)} />}
    <span className="edge" aria-hidden="true">{edge.map(([at, status]) => <i key={at} className={status} style={{ top: `${at * 100}%` }} />)}</span>
  </span>
}
