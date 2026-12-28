import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { Desk } from '../../../components/Desk.tsx'
import { Top } from '../../../components/Top.tsx'
import { open } from '../../../lib/jobs.ts'
import { SITE } from '../../../lib/site.ts'

type Context = { params: Promise<{ id: string }> }
const report = cache(open)

export async function generateMetadata({ params }: Context): Promise<Metadata> {
  return { title: (await report((await params).id))?.title ?? 'Not found' }
}

export default async function ReportPage({ params }: Context) {
  const found = await report((await params).id)
  if (!found) notFound()
  return <><Top><a className="plain small" href="/">Check another report</a></Top><Desk first={found} site={SITE} /></>
}
