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
  bits: Bit[]
}

/** A piece of a line: where it starts and ends, how many letters and digits it has, and the links that lie on it. */
export type Bit = { from: number; to: number; letters: number; links?: string[] }

/** One block of a Word file, in the order they come. */
export type Block = { tag: 'h' | 'p' | 'li' | 'row' | 'note'; text: string; level?: number; label?: string; cells?: string[] }

/** A line of the report where it stands on its page. Places and sizes are parts of the page's width and height, from the top left. */
export type Strip = {
  page: number
  y: number
  high: number
  /** Letters and digits only, see squash(). */
  flat: string
  /** The raised number at its start, which isn't part of the letters. */
  note?: string
  /** From, to, and the number of letters, for each piece. */
  bits: [number, number, number][]
  links?: [string, number, number][]
  /** In a Word file: the block this line belongs to, and how many letters of it come before. */
  block?: number
  before?: number
}

/** What the report looks like, for showing where something stands. A Word file has no pages of its own, so it's cut into parts of about a page. */
export type Paper = { kind: 'pdf' | 'docx'; pages: [width: number, height: number][]; lines: Strip[]; blocks?: (Block & { page: number })[] }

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
  paper?: Paper
}

/** Something the reader of the report has to be told, in words they can act on. */
export class ReadProblem extends Error {}
