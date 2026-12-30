import { getWriteSql } from '@/db/write-client'
import { recordVisit } from './record'
import { rollupIfDue, rollupUsage } from './rollup'

const sql = getWriteSql()!
const S = process.env.APP_SECRET!
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })
const A = { ip: '1.1.1.1', ua: 'UA-A', country: 'TW', secret: S }
const B = { ip: '2.2.2.2', ua: 'UA-B', country: 'US', secret: S }
const at = (s: string) => new Date(s)

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly', 'visit_refused_daily',
    'visit_network_day', 'usage_rollup_run', 'rate_limit_event', 'admin_login_failure', 'admin_session_revoked']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
async function seed() {
  const d1 = at('2026-12-01T02:00:00Z')
  await recordVisit(sql, { ...A, pageType: 'home', now: d1 })
  await recordVisit(sql, { ...A, pageType: 'home', now: d1 })
  await recordVisit(sql, { ...A, pageType: 'school', now: d1 })
  await recordVisit(sql, { ...B, pageType: 'home', now: d1 })
  await recordVisit(sql, { ...A, pageType: 'home', now: at('2026-12-02T02:00:00Z') })
}
beforeEach(async () => {
  await clean()
  await seed()
})
afterAll(async () => {
  await clean()
  await sql.end()
})

const daily = () =>
  rows`select page_type, visitors, views from usage_daily where day='2026-12-01' order by page_type`

test('past days roll up into usage_daily with an all row; today stays', async () => {
  await rollupUsage(sql, at('2026-12-02T03:00:00Z'))
  expect(await daily()).toEqual([
    { page_type: 'all', visitors: 2, views: 4 },
    { page_type: 'home', visitors: 2, views: 3 },
    { page_type: 'school', visitors: 1, views: 1 },
  ])
  expect(await one`select count(*)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 0 })
  expect(await one`select count(*)::int n from visit_day where day='2026-12-02'`).toEqual({ n: 1 })
})

test('running twice changes nothing', async () => {
  await rollupUsage(sql, at('2026-12-02T03:00:00Z'))
  const first = await daily()
  await rollupUsage(sql, at('2026-12-02T03:00:00Z'))
  expect(await daily()).toEqual(first)
  expect(await one`select count(*)::int n from usage_daily`).toEqual({ n: 3 })
})

test('concurrent runs do not conflict', async () => {
  await Promise.all([1, 2, 3].map(() => rollupUsage(sql, at('2026-12-02T03:00:00Z'))))
  expect(await one`select count(*)::int n from usage_daily`).toEqual({ n: 3 })
})

test('past months roll up into usage_monthly; visitor_seen is never deleted', async () => {
  await rollupUsage(sql, at('2027-01-02T03:00:00Z'))
  expect(await rows`select month, visitors from usage_monthly`).toEqual([{ month: '2026-12', visitors: 2 }])
  expect(await one`select count(*)::int n from visit_month`).toEqual({ n: 0 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 2 })
})

test('rollup drops rate-limit codes from before today, keeping the ones a limit still needs', async () => {
  const K = (c: string) => c.repeat(64)
  await sql`delete from rate_limit_event`
  const insert = () => sql`insert into rate_limit_event (purpose, key, created_at) values
    ('older', ${K('a')}, '2026-12-04T14:59:00Z'),
    ('last_hour', ${K('b')}, '2026-12-04T15:30:00Z'),
    ('visit_new', ${K('c')}, '2026-12-04T16:00:00Z')`
  await insert()
  // 00:05 Taipei on 12/05: hourly limits still look back to 23:05 the day before.
  await rollupUsage(sql, at('2026-12-04T16:05:00Z'))
  const left = () => rows`select purpose from rate_limit_event order by purpose`
  expect(await left()).toEqual([{ purpose: 'last_hour' }, { purpose: 'visit_new' }])
  // 23:59 the same day: today's codes are almost a day old and still in use.
  await rollupUsage(sql, at('2026-12-05T15:59:00Z'))
  expect(await left()).toEqual([{ purpose: 'last_hour' }, { purpose: 'visit_new' }])
  // The next day's run removes all of them: no code reaches two days.
  await rollupUsage(sql, at('2026-12-05T16:59:00Z'))
  expect(await left()).toEqual([])
})

test('rollup deletes network rows of past days, expired logouts and old login failures; refusal totals stay', async () => {
  const now = at('2026-12-02T03:00:00Z')
  await sql`insert into visit_refused_daily (day, reason, count) values ('2026-12-01', 'view_cap', 3)`
  await sql`insert into admin_session_revoked (token_hash, expires_at) values
    (${'a'.repeat(64)}, '2026-12-02T02:59:00Z'), (${'b'.repeat(64)}, '2026-12-02T03:01:00Z')`
  await sql`insert into admin_login_failure (minute, count) values ('2026-08-01T00:00:00Z', 2), ('2026-12-01T00:00:00Z', 4)`
  await rollupUsage(sql, now)
  expect(await rows`select distinct day::text from visit_network_day`).toEqual([{ day: '2026-12-02' }])
  expect(await rows`select token_hash from admin_session_revoked`).toEqual([{ token_hash: 'b'.repeat(64) }])
  expect(await rows`select count from admin_login_failure`).toEqual([{ count: 4 }])
  expect(await rows`select count from visit_refused_daily`).toEqual([{ count: 3 }])
})

test('rollupIfDue runs once per Taipei day and does nothing after that', async () => {
  const now = at('2026-12-02T03:00:00Z')
  expect(await rollupIfDue(sql, now)).toBe(true)
  const first = await daily()
  expect(first).toHaveLength(3)
  await sql`insert into visit_day (day, visitor, page_type, views) values ('2026-11-30', ${'f'.repeat(64)}, 'home', 1)`
  expect(await rollupIfDue(sql, at('2026-12-02T15:00:00Z'))).toBe(false)
  expect(await one`select count(*)::int n from visit_day where day = '2026-11-30'`).toEqual({ n: 1 })
  expect(await rollupIfDue(sql, at('2026-12-02T16:00:00Z'))).toBe(true)
  expect(await one`select count(*)::int n from visit_day`).toEqual({ n: 0 })
  expect(await daily()).toEqual(first)
})

test('a row arriving for a day already rolled up is dropped and leaves usage_daily consistent', async () => {
  await rollupUsage(sql, at('2026-12-02T03:00:00Z'))
  const first = await daily()
  // A late write for 12/01: a new visitor on a page type that had no row that day.
  await sql`insert into visit_day (day, visitor, page_type, views) values ('2026-12-01', ${'f'.repeat(64)}, 'explore', 7)`
  await sql`insert into visit_month (month, visitor) values ('2026-12', ${'f'.repeat(64)})`
  await rollupUsage(sql, at('2026-12-02T04:00:00Z'))
  expect(await daily()).toEqual(first)
  expect(await one`select count(*)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 0 })
  const [all] = await rows`select visitors, views from usage_daily where day='2026-12-01' and page_type='all'`
  const [types] = await rows`select sum(views)::int views from usage_daily where day='2026-12-01' and page_type<>'all'`
  expect(types.views).toBe(all.views)
})

test('a late month row is dropped once that month is rolled up', async () => {
  await rollupUsage(sql, at('2027-01-02T03:00:00Z'))
  await sql`insert into visit_month (month, visitor) values ('2026-12', ${'f'.repeat(64)})`
  await rollupUsage(sql, at('2027-01-02T04:00:00Z'))
  expect(await rows`select month, visitors from usage_monthly`).toEqual([{ month: '2026-12', visitors: 2 }])
  expect(await one`select count(*)::int n from visit_month`).toEqual({ n: 0 })
})
