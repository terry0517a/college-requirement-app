import { getWriteSql } from '@/db/write-client'
import * as record from '@/lib/usage/record'
import * as rollup from '@/lib/usage/rollup'
import { POST } from './route'

const sql = getWriteSql()!
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

const req = (path: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/api/visit', {
    method: 'POST',
    body: JSON.stringify({ path }),
    headers: {
      'content-type': 'application/json',
      'user-agent': 'Mozilla/5.0 Chrome/130',
      'x-forwarded-for': '1.2.3.4',
      ...headers,
    },
  })

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly', 'rate_limit_event', 'visit_refused_daily', 'visit_network_day', 'usage_rollup_run']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
beforeEach(clean)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await clean()
  await sql.end()
})

const count = () => one`select count(*)::int n from visit_day`

test('counts a normal page view', async () => {
  const res = await POST(req('/zh/explore'))
  expect(res.status).toBe(204)
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(await count()).toEqual({ n: 1 })
})

test.each([
  ['admin path', () => req('/admin/usage')],
  ['bot', () => req('/zh', { 'user-agent': 'Googlebot' })],
  [
    'no ip',
    () =>
      new Request('http://x/api/visit', {
        method: 'POST',
        body: '{"path":"/zh"}',
        headers: { 'user-agent': 'Mozilla/5.0 Chrome/130' },
      }),
  ],
  [
    'bad json',
    () =>
      new Request('http://x/api/visit', {
        method: 'POST',
        body: 'nope',
        headers: { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'Mozilla/5.0 Chrome/130' },
      }),
  ],
  ['non-string path', () => req(42)],
  ['oversized body', () => req('/zh/' + 'a'.repeat(2000))],
  ['content-length over 1024', () => req('/zh', { 'content-length': '5000' })],
  ['cross-origin Origin', () => req('/zh', { origin: 'https://evil.example' })],
  ['opaque Origin', () => req('/zh', { origin: 'null' })],
  ['Sec-Fetch-Site cross-site', () => req('/zh', { 'sec-fetch-site': 'cross-site' })],
  ['Sec-Fetch-Site same-site', () => req('/zh', { 'sec-fetch-site': 'same-site' })],
])('%s: 204 and nothing written', async (_n, make) => {
  expect((await POST(make())).status).toBe(204)
  expect(await count()).toEqual({ n: 0 })
})

test.each([
  ['same Origin as Host', { origin: 'https://site.example', host: 'site.example' }],
  ['Origin matching the request URL', { origin: 'http://x' }],
  ['Sec-Fetch-Site same-origin', { 'sec-fetch-site': 'same-origin' }],
  ['neither header', {}],
])('%s: counted', async (_n, headers: Record<string, string>) => {
  expect((await POST(req('/zh', headers))).status).toBe(204)
  expect(await count()).toEqual({ n: 1 })
})

test('missing APP_SECRET: 204 and nothing written', async () => {
  const saved = process.env.APP_SECRET
  delete process.env.APP_SECRET
  try {
    expect((await POST(req('/zh'))).status).toBe(204)
  } finally {
    process.env.APP_SECRET = saved
  }
  expect(await count()).toEqual({ n: 0 })
})

test('database error: still 204, and the log carries no ip or ua', async () => {
  vi.spyOn(record, 'recordVisit').mockRejectedValue(new Error('boom 1.2.3.4'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await POST(req('/zh'))).status).toBe(204)
  expect(log).toHaveBeenCalled()
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/1\.2\.3\.4|Chrome/)
})

test('the first visit of a day rolls up earlier days and deletes their codes; later ones do not', async () => {
  const spy = vi.spyOn(rollup, 'rollupUsage')
  await sql`insert into visit_day (day, visitor, page_type, views) values ('2020-01-01', ${'a'.repeat(64)}, 'home', 3)`
  await POST(req('/zh'))
  expect(await rows`select day::text, visitors, views from usage_daily where page_type = 'all'`).toEqual([
    { day: '2020-01-01', visitors: 1, views: 3 },
  ])
  expect(await one`select count(*)::int n from visit_day where day = '2020-01-01'`).toEqual({ n: 0 })
  await POST(req('/zh/explore'))
  await POST(req('/zh', { 'user-agent': 'Mozilla/5.0 Firefox' }))
  expect(spy).toHaveBeenCalledTimes(1)
})

test('a rollup that failed is tried again on the next visit', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const spy = vi.spyOn(rollup, 'rollupUsage').mockRejectedValueOnce(new Error('db'))
  expect((await POST(req('/zh'))).status).toBe(204)
  await POST(req('/zh'))
  expect(spy).toHaveBeenCalledTimes(2)
  expect(await one`select views from visit_day`).toEqual({ views: 2 })
})
