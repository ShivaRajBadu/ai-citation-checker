import type { Evidence as Item } from '../lib/types.ts'
import { isWeb, linkName } from '../lib/words.ts'

export function Evidence({ items }: { items: Item[] }) {
  if (!items.length) return null
  return <ul className="evidence">{items.map((item, at) => <li key={at}>
    {item.say} {isWeb(item.url) && <a href={item.url} target="_blank" rel="noreferrer">{linkName(item.url)}</a>}
    {item.quote && <q>{item.quote}</q>}
  </li>)}</ul>
}
