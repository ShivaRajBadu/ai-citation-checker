import type { NextConfig } from 'next'

// Next.js reports how it is used unless it's told not to. Nothing about a report, or about who checks one, should leave the computer that way.
process.env.NEXT_TELEMETRY_DISABLED ??= '1'

const developing = process.env.NODE_ENV === 'development'
const rules = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${developing ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
  `connect-src 'self'${developing ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  // The PDF reader loads its own files while it runs, so it can't be packed into one.
  serverExternalPackages: ['pdfjs-dist', 'mammoth'],
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // proxy.ts sees every request first and would cut an upload off at 10 MB.
  experimental: { proxyClientMaxBodySize: '41mb' },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: rules },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      // A shared link is a secret. Sites opened from it must not learn the address.
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ],
  }],
}
export default config
