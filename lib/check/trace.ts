import type { Doc } from '../read/types.ts'
import { shorten, unmark } from '../text.ts'
import type { Finding } from '../types.ts'

// What AI tools leave in a text when an answer is copied out of them. People don't type any of this.
const TRACES: [RegExp, string][] = [
  [/:?\s*contentReference\s*\[\s*oaicite\s*:\s*\d+\s*\](?:\s*\{\s*index\s*=\s*\d+\s*\})?|\boaicite\b/gi, 'ChatGPT leaves this mark where it cites a source.'],
  [/[\uE200-\uE2FF]?\bturn\d+(?:search|view|news|image|file|fetch|academia)\d+\b/gi, 'ChatGPT leaves this mark where it cites a source.'],
  [/【\d+(?::\d+)?†[^】]{0,80}】/g, 'ChatGPT leaves this mark where it cites a file.'],
  [/\b(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,6}\+\d{1,2}){2,}/gi, 'ChatGPT shows its sources like this, as a web address with a number after it.'],
  [/\[cite_start\]|\[cite:\s*\d+(?:\s*,\s*\d+)*\]/gi, 'Gemini leaves this mark where it cites a source.'],
  [/[?&]utm_source=(?:chatgpt|openai|perplexity|copilot|gemini|claude)[\w.]*/gi, 'An AI tool adds this to the links it gives.'],
  [/\bas an? (?:ai|large) language model\b|\bas of my last (?:knowledge )?(?:update|training)\b|\bmy knowledge cut-?off\b/gi, 'AI tools write this about themselves.'],
]

/** "pdfexample.org+2example.org+2" is two marks, and the first is stuck to the end of an address. */
function tidy(mark: string) {
  const [first, ...others] = mark.trim().split(/(?<=[a-z]\+\d{1,2})(?=[a-z])/i), known = others.find(one => first.endsWith(one))
  return [known ?? first, ...others].join(' ')
}

/** Finds leftovers of AI tools anywhere in the report: in the text, the source list and the links. */
export function findTraces(doc: Doc): Omit<Finding, 'id'>[] {
  const early = (one: { page?: number }, two: { page?: number }) => (one.page ?? Infinity) - (two.page ?? Infinity) || 0
  const places = [
    ...doc.paras.map(para => ({ text: unmark(para.text), page: para.page, under: para.under, label: undefined as string | undefined })),
    ...doc.entries.map(entry => ({ text: `${unmark(entry.text)} ${entry.links.filter(link => !entry.text.includes(link)).join(' ')}`.trim(), page: entry.page, under: entry.under, label: entry.label?.replace(/^(?:foot|end)note-?/i, 'note ') })),
    ...doc.links.map(link => ({ text: link.url, page: link.page, under: link.under, label: undefined })),
  ].sort(early)
  const out: Omit<Finding, 'id'>[] = [], seen = new Set<string>()
  for (const { text, page, under, label } of places) for (const [look, why] of TRACES) {
    const found = [...text.matchAll(look)]
    if (!found.length) continue
    const from = Math.max(0, found[0].index - 140), around = `${from ? '…' : ''}${text.slice(from).replace(/^\S*\s/, from ? '' : '$&')}`
    // The same source can stand in a footnote and in the list at the end. That's one leftover.
    const key = `${label ?? page} ${found[0][0].slice(-24)} ${label ? '' : around.slice(0, 80)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      kind: 'trace', status: 'look', text: shorten(around, 420), page, under, label: label || undefined,
      say: 'An AI tool left this behind. Check where the source really comes from.',
      evidence: [{ say: why, quote: shorten([...new Set(found.map(one => tidy(one[0])))].join('  '), 200) }],
    })
  }
  return out
}
