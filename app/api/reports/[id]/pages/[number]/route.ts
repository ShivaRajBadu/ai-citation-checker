import { drawPage, isSize } from '../../../../../../lib/draw.ts'
import { load } from '../../../../../../lib/store.ts'

const none = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })

/** One page of a PDF as a picture. "?size=mini" asks for a small one. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; number: string }> }) {
  const { id, number } = await params, size = new URL(request.url).searchParams.get('size') ?? 'page'
  if (!/^\d{1,4}$/.test(number) || !isSize(size)) return none()
  const report = await load(id)
  if (report?.kind !== 'pdf') return none()
  const picture = await drawPage(id, Number(number), size, request.signal).catch(problem => { console.error('This page couldn’t be drawn:', problem); return null })
  if (!picture) return none()
  return new Response(picture as Uint8Array<ArrayBuffer>, { headers: {
    'content-type': 'image/webp',
    // A deleted report must not live on in the browser, and no other website may show its pages.
    'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin',
  } })
}
