import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import type { ReactNode } from 'react'
import { NAME } from '../lib/site.ts'
import './globals.css'

// Made so that similar letters and figures can be told apart. That's what checking a source comes down to.
const sans = localFont({ src: './fonts/atkinson.woff2', weight: '400 700', variable: '--font-sans', display: 'swap' })
// Only for words from the report and from its sources, so that it's always clear who is speaking.
const serif = localFont({ src: './fonts/source-serif.woff2', weight: '400 600', variable: '--font-serif', display: 'swap' })

export const metadata: Metadata = {
  title: { default: NAME, template: `%s | ${NAME}` },
  description: 'Finds sources that don’t exist, quotes that don’t match and totals that don’t add up, before a report goes out.',
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: '#dfe6e0' }

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${serif.variable}`}><body>{children}</body></html>
}
