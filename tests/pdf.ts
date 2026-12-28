/** Writes a small PDF: every piece of text at its own place, in points from the bottom left of an A4 page. */
export type Bit = { x: number; y: number; text: string; size?: number }

export function pdfOf(pages: Bit[][], links: { page: number; at: [number, number, number, number]; url: string }[] = []): Uint8Array {
  const objects: string[] = []
  const add = (body: string) => objects.push(body)
  const clean = (text: string) => [...text].map(char => {
    const code = { '“': 147, '”': 148, '‘': 145, '’': 146, '–': 150, '—': 151 }[char] ?? char.charCodeAt(0)
    return code > 126 || '()\\'.includes(char) ? `\\${code.toString(8).padStart(3, '0')}` : char
  }).join('')
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('')
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  pages.forEach((bits, at) => {
    const stream = bits.map(bit => `BT /F1 ${bit.size ?? 10} Tf 1 0 0 1 ${bit.x} ${bit.y} Tm (${clean(bit.text)}) Tj ET`).join('\n')
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const notes = links.filter(link => link.page === at + 1).map(link => add(`<< /Type /Annot /Subtype /Link /Rect [${link.at.join(' ')}] /A << /S /URI /URI (${link.url}) >> >>`))
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R /Annots [${notes.map(id => `${id} 0 R`).join(' ')}] /Resources << /Font << /F1 3 0 R >> >> >>`))
  })
  objects[1] = `<< /Type /Pages /Kids [${kids.map(id => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.7\n'
  const places = objects.map((body, at) => { const place = out.length; out += `${at + 1} 0 obj\n${body}\nendobj\n`; return place })
  const start = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map(place => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`
  return new Uint8Array(Buffer.from(out, 'latin1'))
}

/** Lines of running text, one under the other. */
export const column = (lines: string[], x: number, top: number, size = 10): Bit[] => lines.map((text, at) => ({ x, y: top - at * size * 1.3, text, size }))
