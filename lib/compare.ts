import { squash } from './text.ts'

export type Piece = { text: string; same: boolean }

/** Sets two texts beside each other word by word and says which words both have, in the same order.
 *  What stands in the second text before the first shared word and after the last one only surrounds it. */
export function compareWords(one: string, two: string): { one: Piece[]; two: Piece[]; before: string; after: string } {
  const a = one.split(/\s+/).filter(Boolean), b = two.split(/\s+/).filter(Boolean), x = a.map(squash), y = b.map(squash)
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = x[i] && x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const left = new Set<number>(), right: number[] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (x[i] && x[i] === y[j]) { left.add(i++); right.push(j++) } else if (table[i + 1][j] >= table[i][j + 1]) i++; else j++
  }
  // A lone "the" far before the passage is chance. The passage is the longest run without a wide gap.
  let best: number[] = [], run: number[] = []
  for (const at of right) { if (run.length && at - run.at(-1)! > 6) run = []; run.push(at); if (run.length > best.length) best = [...run] }
  const from = best[0] ?? 0, to = (best.at(-1) ?? b.length - 1) + 1, shared = new Set(best)
  return {
    one: pieces(a.map((word, at) => ({ text: word, same: left.has(at) || !x[at] }))),
    two: pieces(b.slice(from, to).map((word, at) => ({ text: word, same: shared.has(from + at) || !y[from + at] }))),
    before: b.slice(0, from).join(' '), after: b.slice(to).join(' '),
  }
}

/** Neighbours of one kind become one piece. */
function pieces(words: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const word of words) {
    const last = out.at(-1)
    if (last?.same === word.same) last.text += ' ' + word.text
    else out.push({ ...word })
  }
  return out
}
