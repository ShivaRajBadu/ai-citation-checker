/** What a report looks like once it has been read, whatever kind of file it came from. */
export type Line = {
  text: string
  page: number
  x: number
  y: number
  size: number
  /** Left edge of the column this line stands in. */
  left: number
  /** Where the line sits across the page: whole width, or one side of two columns. */
  side: 'full' | 'left' | 'right'
  links: string[]
}

export type Para = { text: string; page?: number; under?: string; /** Part of a list of sources. */ listed?: boolean }
export type Entry = { label?: string; text: string; page?: number; under?: string; links: string[] }
export type Table = { rows: string[][]; page?: number; under?: string }
export type Link = { url: string; text: string; page?: number; under?: string }

export type Doc = {
  kind: 'pdf' | 'docx'
  title: string
  pages?: number
  paras: Para[]
  /** The sources: every reference list, and the footnotes. */
  entries: Entry[]
  /** The page of a source list that couldn't be cut into sources. */
  unread?: number
  tables: Table[]
  /** Links in the running text, outside the reference list. */
  links: Link[]
}

/** Something the reader of the report has to be told, in words they can act on. */
export class ReadProblem extends Error {}
