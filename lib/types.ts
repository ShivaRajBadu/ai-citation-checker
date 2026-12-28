export type Status = 'missing' | 'look' | 'unchecked' | 'found'
export type Kind = 'source' | 'link' | 'quote' | 'total' | 'trace'

/** What the checker saw, so nobody has to take its word for it. */
export type Evidence = { say: string; url?: string; quote?: string }

export type Finding = {
  id: string
  kind: Kind
  status: Status
  /** The words from the report. */
  text: string
  label?: string
  page?: number
  under?: string
  say: string
  evidence: Evidence[]
  decision?: { verdict: 'fine' | 'fix'; note: string; at: string }
}

export type Report = {
  id: string
  title: string
  file: string
  kind: 'pdf' | 'docx'
  size: number
  pages?: number
  at: string
  state: 'reading' | 'checking' | 'done' | 'failed'
  problem?: string
  progress: { done: number; all: number }
  findings: Finding[]
  /** Catalogues that didn't answer during the check. */
  silent: string[]
  share?: string
  finished?: string
}
