import { readFileSync } from 'node:fs'
import { getWriteSql } from '@/db/write-client'
import * as rollup from '@/lib/usage/rollup'

vi.mock('next/server', () => ({ connection: async () => {} }))
const { GET } = await import('./route')

const sql = getWriteSql()!
async function clean() {
  for (const t of ['visit_day', 'usage_daily', 'usage_rollup_run']) await sql.unsafe(`delete from ${t}`)
}
beforeEach(clean)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await clean()
  await sql.end()
})

test('rolls up a past day without any visit, and repeated calls change nothing', async () => {
  await sql`insert into visit_day (day, visitor, page_type, views) values ('2020-01-01', ${'a'.repeat(64)}, 'home', 3)`
  const spy = vi.spyOn(rollup, 'rollupUsage')
  const totals = async () => [...(await sql`select day::text, page_type, visitors, views from usage_daily order by page_type`)]
  for (let i = 0; i < 3; i++) {
    const res = await GET()
    expect(res.status).toBe(204)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe('')
    expect(await totals()).toEqual([
      { day: '2020-01-01', page_type: 'all', visitors: 1, views: 3 },
      { day: '2020-01-01', page_type: 'home', visitors: 1, views: 3 },
    ])
  }
  expect(await sql`select 1 from visit_day`).toHaveLength(0)
  expect(await sql`select 1 from usage_rollup_run`).toHaveLength(1)
  spy.mockRestore()
})

test('a failure answers 500, so the scheduler shows it, without details', async () => {
  vi.spyOn(rollup, 'rollupIfDue').mockRejectedValue(new Error('secret detail'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const res = await GET()
  expect(res.status).toBe(500)
  expect(await res.text()).toBe('')
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret detail')
})

test('without a write database it does nothing', async () => {
  const saved = process.env.DATABASE_WRITE_URL
  delete process.env.DATABASE_WRITE_URL
  try {
    expect((await GET()).status).toBe(204)
  } finally {
    process.env.DATABASE_WRITE_URL = saved
  }
})

test('vercel.json calls this route once a day, in the first hour of the Taipei day', () => {
  const cfg = JSON.parse(readFileSync('vercel.json', 'utf8'))
  // 16:00–16:59 UTC is 00:00–00:59 in Taipei. The free plan allows one run a day.
  expect(cfg.crons).toEqual([{ path: '/api/usage-rollup', schedule: '5 16 * * *' }])
})
