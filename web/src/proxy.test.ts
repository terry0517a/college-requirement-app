import { NextRequest } from 'next/server'
import { afterEach, expect, test, vi } from 'vitest'

const getOwnCase = vi.fn()
vi.mock('@/lib/cases/manage', () => ({ getOwnCase: (t: string) => getOwnCase(t) }))

const { config, proxy } = await import('./proxy')
const TOKEN = 'a'.repeat(64)
const req = () => new NextRequest(`http://localhost/zh/cases/manage/${TOKEN}`)

afterEach(() => {
  getOwnCase.mockReset()
  vi.useRealTimers()
})

test('an unknown manage token is rewritten to the 404 page', async () => {
  getOwnCase.mockResolvedValue(null)
  const res = await proxy(req())
  expect(res?.headers.get('x-middleware-rewrite')).toContain('/zh/404')
})

test('a known manage token passes through to the page', async () => {
  getOwnCase.mockResolvedValue({ id: 1 })
  expect(await proxy(req())).toBeUndefined()
})

test('a database error lets the request through', async () => {
  getOwnCase.mockRejectedValue(new Error('db down'))
  expect(await proxy(req())).toBeUndefined()
})

test('a lookup that never finishes lets the request through after about 2.5 seconds', async () => {
  vi.useFakeTimers()
  getOwnCase.mockReturnValue(new Promise(() => {}))
  let settled = false
  const p = proxy(req()).then((r) => {
    settled = true
    return r
  })
  await vi.advanceTimersByTimeAsync(2000)
  expect(settled).toBe(false)
  await vi.advanceTimersByTimeAsync(600)
  expect(settled).toBe(true)
  expect(await p).toBeUndefined()
})

const go = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost${path}`, { headers }))
const location = async (path: string, headers?: Record<string, string>) => {
  const u = new URL((await go(path, headers))!.headers.get('location')!)
  return u.pathname + u.search
}

test.each([
  ['/ZH', '/zh'],
  ['/EN', '/en'],
  ['/Zh/explore', '/zh/explore'],
  ['/EN/schools/25?tab=a&q=MIT', '/en/schools/25?tab=a&q=MIT'],
  [`/ZH/cases/manage/${'A'.repeat(8)}`, `/zh/cases/manage/${'A'.repeat(8)}`],
])('a capitalised locale %s redirects to %s', async (from, to) => {
  expect((await go(from))!.status).toBe(307)
  expect(await location(from, { 'accept-language': 'en-US' })).toBe(to)
})

test('paths without a locale still get one; lower-case locales pass through', async () => {
  expect(await location('/schools/25', { 'accept-language': 'en-US' })).toBe('/en/schools/25')
  expect(await location('/', { 'accept-language': 'zh-TW' })).toBe('/zh')
  expect(await go('/zh/explore')).toBeUndefined()
})

test('admin pages get a script policy with a fresh nonce, on the request and the response', async () => {
  const seen = new Set<string>()
  for (const path of ['/admin', '/admin/login', '/admin/usage']) {
    const res = (await go(path))!
    const csp = res.headers.get('content-security-policy')!
    const nonce = /script-src 'self' 'nonce-([A-Za-z0-9+/=]{20,})' 'strict-dynamic'/.exec(csp)?.[1]
    expect(nonce, path).toBeTruthy()
    seen.add(nonce!)
    expect(csp).not.toMatch(/script-src[^;]*unsafe/)
    for (const d of ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'"]) expect(csp).toContain(d)
    // Next.js reads the nonce from the request header while rendering.
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(csp)
    expect(res.headers.get('location')).toBeNull()
  }
  expect(seen.size).toBe(3)
})

test('the proxy runs on /admin and still skips /api and files', () => {
  const hit = (p: string) => config.matcher.some((m) => new RegExp(`^${m.replace('/:path*', '(?:/.*)?')}$`).test(p))
  for (const p of ['/admin', '/admin/login', '/admin/usage/export', '/zh', '/ZH/explore']) expect(hit(p), p).toBe(true)
  for (const p of ['/api/visit', '/_next/static/x.js', '/favicon.ico']) expect(hit(p), p).toBe(false)
})
