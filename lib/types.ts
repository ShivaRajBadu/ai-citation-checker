export type Status = 'missing' | 'look' | 'unchecked' | 'found'
export type Kind = 'source' | 'link' | 'quote' | 'total' | 'trace'

/** A place on a page: its number, and from the left, from the top, width and height as parts of the page. */
export type Spot = [page: number, x: number, y: number, width: number, height: number]

/** A part of the text of a Word file. */
export type Words = [block: number, from: number, to: number][]

/** What the checker saw, so nobody has to take its word for it. */
export type Evidence = {
  say: string
  url?: string
  quote?: string
  /** What a catalogue has, and which parts of it differ from the report. */
  work?: { title: string; authors: string[]; year?: number; where?: string; from: string; differs: ('title' | 'authors' | 'year')[] }
  /** The figures above a total, what they add up to, what the report says instead, and the difference. */
  sum?: { rows: [name: string, figure: string][]; all: string; said: string; off: string }
  at?: Spot[]
  words?: Words
}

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
  /** The text sums up several places in the checker's own words. */
  ours?: true
  /** The catalogues that answered. */
  asked?: string[]
  /** Where it stands in the report, one place for every line. */
  at?: Spot[]
  /** In a Word file: the block it stands in, and its first and last letter there. */
  words?: Words
  /** The other places that name the same source. */
  also?: { label?: string; page?: number; text?: string; at?: Spot[]; words?: Words }[]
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
  /** The findings know where they stand on their pages. */
  placed?: boolean
}
