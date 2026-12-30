import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { defaultLocale, hasLocale } from '@/i18n/config'
import { getOwnCase } from '@/lib/cases/manage'
import { BASE_CSP } from '@/lib/server/csp'

function pickLocale(req: NextRequest): string {
  const header = req.headers.get('accept-language') ?? ''
  for (const part of header.split(',')) {
    const base = part.split(';')[0].trim().toLowerCase().split('-')[0]
    if (hasLocale(base)) return base
  }
  return defaultLocale
}

const LOOKUP_TIMEOUT_MS = 2500

// A database error, or a lookup slower than LOOKUP_TIMEOUT_MS, lets the request through:
// the page then decides (and fails visibly). A hung connection must not hang the proxy.
async function ownCaseExists(token: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), LOOKUP_TIMEOUT_MS)
  })
  try {
    return await Promise.race([getOwnCase(token).then((c) => c !== null), timeout])
  } catch {
    return true
  } finally {
    clearTimeout(timer)
  }
}

const MANAGE = /^\/(zh|en)\/cases\/manage\/([^/]+)\/?$/

// Admin pages run only scripts that carry this request's nonce. Next.js reads the nonce from
// the request header and puts it on its own scripts, which works because the admin layout
// renders per request (public pages are prerendered, so they cannot use one). The other
// directives repeat next.config.ts, because this header replaces that one.
function withAdminPolicy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const dev = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''
  const csp = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}; ${BASE_CSP}`
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return withAdminPolicy(request)
  const prefixed = pathname.split('/')[1]
  if (hasLocale(prefixed)) {
    // A case manage link that leads nowhere must get a real 404 status. The page itself
    // cannot do that: with Cache Components a request-time page has already started a
    // 200 response by the time its lookup finishes. Unknown, malformed and deleted tokens
    // all end on the same not-found page.
    const m = MANAGE.exec(pathname)
    if (m && (request.method === 'GET' || request.method === 'HEAD') && !(await ownCaseExists(m[2]))) {
      request.nextUrl.pathname = `/${m[1]}/404`
      return NextResponse.rewrite(request.nextUrl)
    }
    return
  }
  // Phones capitalise typed addresses: /ZH/explore means /zh/explore.
  const lower = prefixed.toLowerCase()
  if (hasLocale(lower)) {
    request.nextUrl.pathname = `/${lower}${pathname.slice(prefixed.length + 1)}`
    return NextResponse.redirect(request.nextUrl, 307)
  }
  request.nextUrl.pathname = `/${pickLocale(request)}${pathname === '/' ? '' : pathname}`
  return NextResponse.redirect(request.nextUrl, 307)
}

export const config = {
  matcher: ['/((?!api|admin|_next/static|_next/image|.*\\..*).*)', '/admin/:path*'],
}
