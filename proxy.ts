import { type NextRequest, NextResponse } from 'next/server'

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i

/** The checker has no sign-in, so it only works on the computer it runs on. From anywhere else, only shared reports can be opened. */
export function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? ''
  const passedOn = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'].some(name => {
    const from = request.headers.get(name)
    return from && !/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(from)
  })
  const local = LOCAL.test(host) && !passedOn
  const { pathname } = request.nextUrl
  if (!local && !/^\/(s\/[\w-]+$|_next\/static\/|icon\.svg$)/.test(pathname)) return new NextResponse('Not found', { status: 404 })
  // Another website open in the same browser must not be able to upload, change or delete anything here.
  if (!['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('origin')
    if (!local || !origin || new URL(origin).host !== host) return new NextResponse('Not allowed', { status: 403 })
  }
  return NextResponse.next()
}
