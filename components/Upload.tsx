'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon } from './Sign.tsx'

const MOST = 40 * 1024 * 1024

/** An empty sheet beside the reports. A file can be dropped anywhere on the page. */
export function Upload() {
  const router = useRouter()
  const [over, setOver] = useState(false), [busy, setBusy] = useState(''), [problem, setProblem] = useState('')

  async function send(file?: File) {
    if (!file || busy) return
    if (file.size > MOST) return setProblem('This file is larger than 40 MB. Save a smaller copy and try again.')
    setProblem('')
    setBusy(file.name)
    try {
      const answer = await fetch('/api/reports', { method: 'POST', body: file, headers: { 'x-file-name': encodeURIComponent(file.name) } })
      const result = await answer.json()
      if (!answer.ok) throw new Error(result.problem)
      router.push(`/r/${result.id}`)
    } catch (problem) {
      setBusy('')
      setProblem(problem instanceof TypeError || !(problem as Error).message ? 'The file didn’t arrive. Try again.' : (problem as Error).message)
    }
  }

  const latest = useRef(send)
  useEffect(() => { latest.current = send })
  useEffect(() => {
    const files = (event: DragEvent) => event.dataTransfer?.types.includes('Files')
    const above = (event: DragEvent) => { if (files(event)) { event.preventDefault(); setOver(true) } }
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setOver(false) }
    const drop = (event: DragEvent) => { if (files(event)) { event.preventDefault(); setOver(false); void latest.current(event.dataTransfer!.files[0]) } }
    addEventListener('dragover', above); addEventListener('dragleave', leave); addEventListener('drop', drop)
    return () => { removeEventListener('dragover', above); removeEventListener('dragleave', leave); removeEventListener('drop', drop) }
  }, [])

  return <div className={`new${over ? ' over' : ''}`}>
    <label>
      <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={!!busy}
        onChange={event => { void send(event.target.files?.[0]); event.target.value = '' }} />
      <Icon name="drop" />
      <span className="call">{busy ? 'Opening the report…' : over ? 'Let go to check it' : 'Drop a report here'}</span>
      <span className="button main">{busy ? 'One moment' : 'Choose a file'}</span>
      <span className="kinds-of-file">{busy || 'PDF or Word, up to 40 MB'}</span>
    </label>
    <p role="alert" className="problem">{problem}</p>
  </div>
}
