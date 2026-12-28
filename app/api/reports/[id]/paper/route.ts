import { load, paperOf } from '../../../../../lib/store.ts'
import { outlines } from '../../../../../lib/read/paper.ts'

/** The size of every page and a small drawing of its lines. For a Word file, the text itself as well, because there's no picture of it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const paper = await load(id) && await paperOf(id)
  if (!paper) return Response.json({ problem: 'The pages aren’t ready yet.' }, { status: 404, headers: { 'cache-control': 'no-store' } })
  const drawn = outlines(paper)
  return Response.json({ kind: paper.kind, pages: paper.pages.map(([width, height], at) => [width, height, drawn[at]]), blocks: paper.blocks }, { headers: { 'cache-control': 'no-store' } })
}
