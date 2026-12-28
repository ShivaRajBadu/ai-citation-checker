import { letGo } from '../../../../lib/draw.ts'
import { isRunning, open, start } from '../../../../lib/jobs.ts'
import { remove, share, update } from '../../../../lib/store.ts'

type Context = { params: Promise<{ id: string }> }
const none = () => Response.json({ problem: 'This report isn’t here any more.' }, { status: 404 })

export async function GET(_: Request, { params }: Context) {
  const report = await open((await params).id)
  return report ? Response.json(report, { headers: { 'cache-control': 'no-store' } }) : none()
}

/** One of: decide about a finding, switch the shared link, or check again. */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params
  const body = await request.json().catch(() => null) as { finding?: unknown; verdict?: unknown; note?: unknown; share?: unknown; again?: unknown } | null
  if (!body) return Response.json({ problem: 'That didn’t arrive complete.' }, { status: 400 })

  if (typeof body.share === 'boolean') {
    const report = await open(id)
    if (!report) return none()
    if (body.share && report.state !== 'done') return Response.json({ problem: 'Wait until the check is finished.' }, { status: 409 })
    return Response.json({ share: await share(id, body.share) })
  }
  if (body.again === true) {
    if (isRunning(id)) return Response.json({ problem: 'It’s being checked already.' }, { status: 409 })
    const report = await update(id, report => { report.state = 'reading'; report.problem = undefined; report.progress = { done: 0, all: 0 } })
    if (!report) return none()
    start(id)
    return Response.json(report)
  }
  const { finding, verdict, note } = body
  if (typeof finding !== 'string' || !(verdict === 'fine' || verdict === 'fix' || verdict === null) || (note !== undefined && typeof note !== 'string')) {
    return Response.json({ problem: 'That isn’t something a finding can be marked as.' }, { status: 400 })
  }
  let hit = false
  const report = await update(id, report => {
    const one = report.findings.find(one => one.id === finding)
    if (!one) return
    hit = true
    one.decision = verdict ? { verdict, note: (note ?? '').trim().slice(0, 1000), at: new Date().toISOString() } : undefined
  })
  return report && hit ? Response.json(report) : none()
}

export async function DELETE(_: Request, { params }: Context) {
  const { id } = await params
  if (isRunning(id)) return Response.json({ problem: 'Wait until the check is finished.' }, { status: 409 })
  await letGo(id)
  await remove(id)
  return new Response(null, { status: 204 })
}
