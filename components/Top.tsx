import type { ReactNode } from 'react'
import { NAME } from '../lib/site.ts'
import type { Status } from '../lib/types.ts'

export function Top({ children, home = true }: { children?: ReactNode; home?: boolean }) {
  // The mark is a plain file, so there is nothing for the image service to do.
  // eslint-disable-next-line @next/next/no-img-element
  const brand = <><img src="/icon.svg" alt="" width={22} height={22} />{NAME}</>
  return <header className="top">{home ? <a className="brand" href="/">{brand}</a> : <span className="brand">{brand}</span>}{children}</header>
}

/** Each result has its own shape as well as its own colour. */
export function Mark({ status }: { status: Status }) {
  return <svg viewBox="0 0 10 10" className={status} aria-hidden="true">
    {status === 'missing' ? <rect width="10" height="10" /> : status === 'look' ? <path d="M5 0 10 9.4H0z" /> : status === 'unchecked' ? <rect y="3.5" width="10" height="3" /> : <circle cx="5" cy="5" r="5" />}
  </svg>
}
