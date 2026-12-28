import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import type { ReactNode } from 'react'
import { NAME } from '../lib/site.ts'
import './globals.css'

const geist = localFont({ src: './fonts/geist.woff2', weight: '400 700', variable: '--font-geist', display: 'swap' })

export const metadata: Metadata = {
  title: { default: NAME, template: `%s | ${NAME}` },
  description: 'Finds sources that don’t exist, quotes that don’t match and totals that don’t add up, before a report goes out.',
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: '#f1f4f6' }

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" className={geist.variable}><body>{children}</body></html>
}
