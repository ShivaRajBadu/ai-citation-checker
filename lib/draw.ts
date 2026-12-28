import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getDocument, type PDFDocumentProxy, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { save } from './keep.ts'
import { Lane } from './lane.ts'
import { fileOf, folderOf } from './store.ts'

const LIB = join(process.cwd(), 'node_modules/pdfjs-dist/')
/** How wide a picture is: for reading, for the cover on the start screen, and for the overview of all pages. */
const WIDTHS = { page: 1500, cover: 560, mini: 260 }
export type Size = keyof typeof WIDTHS
export const isSize = (size: string): size is Size => Object.hasOwn(WIDTHS, size)
const MOST_HIGH = 5000, PATIENCE = 20_000, REST = 60_000

type Canvas = { canvas: { toBuffer: (type: string, quality?: number) => Uint8Array }; context: CanvasRenderingContext2D }
type Kept = { pdf: Promise<PDFDocumentProxy>; close: () => Promise<void>; users: number; timer?: ReturnType<typeof setTimeout> }
type State = { reading: Lane; small: Lane; open: Map<string, Kept>; gone: Set<string> }
// Next reloads modules while developing. An open file has to survive that.
const state: State = ((globalThis as { __draw?: State }).__draw ??= { reading: new Lane(1, 0), small: new Lane(1, 0), open: new Map(), gone: new Set() })

/** Draws one page of a PDF as a picture. It's drawn once and then kept beside the report. */
export async function drawPage(id: string, number: number, size: Size, signal?: AbortSignal): Promise<Uint8Array | null> {
  const path = join(folderOf(id), 'pages', `${number}-${size}.webp`)
  const ready = () => readFile(path).then(data => new Uint8Array(data), () => null)
  // A page that somebody wants to read doesn't wait until all the small ones are done.
  return await ready() ?? (size === 'page' ? state.reading : state.small).run(async () => {
    // Somebody else may have asked for the same page a moment ago, or whoever asked has moved on.
    const drawn = await ready()
    if (drawn || signal?.aborted || state.gone.has(id)) return drawn
    return using(id, async pdf => {
      if (number < 1 || number > pdf.numPages) return null
      const page = await pdf.getPage(number)
      try {
        const plain = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: Math.min(WIDTHS[size] / plain.width, MOST_HIGH / plain.height) })
        const { canvas, context } = (pdf.canvasFactory as { create: (width: number, height: number) => Canvas }).create(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)))
        const task = page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context, viewport, background: '#fff' })
        const timer = setTimeout(() => task.cancel(), PATIENCE)
        await task.promise.finally(() => clearTimeout(timer))
        const data = new Uint8Array(canvas.toBuffer('image/webp', size === 'page' ? 80 : 84))
        if (state.gone.has(id)) return null
        await save(path, data)
        return data
      } finally { page.cleanup() }
    })
  })
}

/** Keeps a file open for a minute after its last page, because people look at one page after another. */
async function using<T>(id: string, job: (pdf: PDFDocumentProxy) => Promise<T>): Promise<T> {
  let kept = state.open.get(id)
  if (!kept) {
    const task = fileOf(id).then(data => getDocument({
      data, verbosity: VerbosityLevel.ERRORS, cMapUrl: `${LIB}cmaps/`, cMapPacked: true, standardFontDataUrl: `${LIB}standard_fonts/`, wasmUrl: `${LIB}wasm/`, iccUrl: `${LIB}iccs/`,
    }))
    kept = { pdf: task.then(task => task.promise), close: async () => (await task).destroy(), users: 0 }
    state.open.set(id, kept)
  }
  clearTimeout(kept.timer)
  kept.users++
  try { return await job(await kept.pdf) } finally {
    if (!--kept.users) {
      kept.timer = setTimeout(() => void shut(id), REST)
      kept.timer.unref?.()
    }
  }
}

async function shut(id: string) {
  const kept = state.open.get(id)
  if (!kept) return
  clearTimeout(kept.timer)
  state.open.delete(id)
  await kept.close().catch(() => {})
}

/** Before a report is deleted: closes its file, and waits until none of its pages can be saved any more. */
export async function letGo(id: string) {
  state.gone.add(id)
  await Promise.all([state.reading, state.small].map(lane => lane.run(async () => {})))
  await shut(id)
}
