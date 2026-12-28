import type { ReactNode } from 'react'
import { NAME } from '../lib/site.ts'

// The mark is a plain file, so there is nothing for the image service to do.
// eslint-disable-next-line @next/next/no-img-element
export const Logo = () => <img src="/icon.svg" alt="" width={28} height={28} />

/** Clients come by a shared link. Their page is narrow, and the start screen isn't theirs. */
export function Top({ children, home = true }: { children?: ReactNode; home?: boolean }) {
  const brand = <><Logo />{NAME}</>
  return <header className={home ? 'top' : 'top narrow'}>{home ? <a className="brand" href="/">{brand}</a> : <span className="brand">{brand}</span>}{children}</header>
}
