'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

const MOST = 40 * 1024 * 1024

export function Upload() {
  const router = useRouter()
  const [over, setOver] = useState(false), [busy, setBusy] = useState(''), [problem, setProblem] = useState('')

  async function send(file?: File) {
    if (!file || busy) return
    setProblem('')
    if (file.size > MOST) return setProblem('This file is larger than 40 MB. Save a smaller copy and try again.')
    setBusy(file.name)
    try {
      const answer = await fetch('/api/reports', { method: 'POST', body: file, headers: { 'x-file-name': encodeURIComponent(file.name) } })
      const body = await answer.json()
      if (!answer.ok) throw new Error(body.problem)
      router.push(`/r/${body.id}`)
    } catch (problem) {
      setBusy('')
      setProblem(problem instanceof TypeError || !(problem as Error).message ? 'The file didn’t arrive. Try again.' : (problem as Error).message)
    }
  }

  return <label className={`drop${over ? ' over' : ''}`}
    onDragOver={event => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
    onDrop={event => { event.preventDefault(); setOver(false); send(event.dataTransfer.files[0]) }}>
    <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={!!busy}
      onChange={event => { send(event.target.files?.[0]); event.target.value = '' }} />
    <span className="button main">{busy ? 'Uploading…' : 'Choose a file'}</span>
    <span className="quiet">{busy || 'or drop it here. PDF or Word (.docx), up to 40 MB.'}</span>
    <span role="alert" className="problem">{problem}</span>
  </label>
}
