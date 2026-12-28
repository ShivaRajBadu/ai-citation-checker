import { readDocx } from './docx.ts'
import { readPdf } from './pdf.ts'
import { type Doc, ReadProblem } from './types.ts'

export const MOST_BYTES = 40 * 1024 * 1024

/** Goes by what is in the file, not by what its name ends with. */
export function kindOf(data: Uint8Array): 'pdf' | 'docx' | null {
  const start = Buffer.from(data.subarray(0, 1024))
  if (start.includes('%PDF-')) return 'pdf'
  return start[0] === 0x50 && start[1] === 0x4b && Buffer.from(data).includes('word/document.xml') ? 'docx' : null
}

export async function read(data: Uint8Array): Promise<Doc> {
  const kind = kindOf(data)
  if (!kind) throw new ReadProblem('This isn’t a PDF or a Word file (.docx). Older .doc files need to be saved as .docx first.')
  // The PDF reader takes the bytes over, so it gets a copy.
  return kind === 'pdf' ? readPdf(data.slice()) : readDocx(data)
}
