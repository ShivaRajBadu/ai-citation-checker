import { start } from '../../../lib/jobs.ts'
import { kindOf, MOST_BYTES } from '../../../lib/read/index.ts'
import { create } from '../../../lib/store.ts'

const say = (problem: string, status: number) => Response.json({ problem }, { status })

/** Takes the file as it is, with its name in a header, and stops reading once it is too big. */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length')) > MOST_BYTES) return say('This file is larger than 40 MB. Save a smaller copy and try again.', 413)
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += part.length
    if (size > MOST_BYTES) return say('This file is larger than 40 MB. Save a smaller copy and try again.', 413)
    parts.push(part)
  }
  const data = new Uint8Array(Buffer.concat(parts))
  if (!data.length) return say('This file is empty.', 400)
  const kind = kindOf(data)
  if (!kind) return say('This isn’t a PDF or a Word file (.docx). Older .doc files need to be saved as .docx first.', 415)
  let name = 'Report'
  try { name = decodeURIComponent(request.headers.get('x-file-name') ?? '').replace(/[\p{Cc}\\/]/gu, '').trim().slice(0, 200) || name } catch { /* Keeps the plain name. */ }
  const report = await create(name, kind, data)
  start(report.id)
  return Response.json({ id: report.id }, { status: 201 })
}
