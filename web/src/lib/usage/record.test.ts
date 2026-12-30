import { getWriteSql } from '@/db/write-client'
import { MAX_NETWORK_VIEWS, MAX_NEW_PER_SOURCE, MAX_VIEWS } from './limits'
import { recordVisit } from './record'

const sql = getWriteSql()!
const S = process.env.APP_SECRET!
const V = { ip: '1.2.3.4', ua: 'UA1', country: 'TW', pageType: 'home' as const, secret: S }
const rows = async (q: TemplateStringsArray, ...a: never[]) => [...(await sql(q, ...a))]
const one = async (q: TemplateStringsArray, ...a: never[]) => ({ ...(await rows(q, ...a))[0] })

async function clean() {
  for (const t of ['visit_day', 'visit_month', 'visitor_seen', 'usage_daily', 'usage_monthly', 'rate_limit_event', 'visit_refused_daily', 'visit_network_day', 'usage_rollup_run']) {
    await sql.unsafe(`delete from ${t}`)
  }
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})

const refused = () => rows`select day::text, reason, count from visit_refused_daily order by day, reason`

test('the limits are the published ones', () => {
  expect([MAX_NEW_PER_SOURCE, MAX_VIEWS, MAX_NETWORK_VIEWS]).toEqual([30, 40, 1500])
})

test('25 reloads: one visitor, 25 views, one lifetime visitor, nothing refused', async () => {
  for (let i = 0; i < 25; i++) await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  expect(await one`select count(*)::int n, sum(views)::int v from visit_day`).toEqual({ n: 1, v: 25 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 1 })
})

test('same browser on both sides of Taipei midnight counts once per day, once ever', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T15:59:59Z') })
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T16:00:00Z') })
  expect(await one`select count(distinct day)::int n from visit_day`).toEqual({ n: 2 })
  expect(await one`select count(*)::int n, min(first_day)::text d from visitor_seen`).toEqual({
    n: 1,
    d: '2026-12-01',
  })
})

test('no raw ip or ua is stored anywhere', async () => {
  await recordVisit(sql, { ...V, now: new Date('2026-12-01T02:00:00Z') })
  for (const t of ['visit_day', 'visit_month', 'visitor_seen']) {
    const dump = JSON.stringify(await sql.unsafe(`select * from ${t}`))
    expect(dump).not.toContain('1.2.3.4')
    expect(dump).not.toContain('UA1')
  }
})

const T = new Date('2026-12-01T02:00:00Z')
// Distinct user-agents that stay distinct once version numbers are stripped.
const ua = (i: number) => `UA-${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`

test('one source gets at most 30 new visitor codes a day; the rest leave no row anywhere', async () => {
  for (let i = 0; i < 35; i++) await recordVisit(sql, { ...V, ua: ua(i), now: T })
  expect(await one`select count(distinct visitor)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 30 })
  expect(await one`select count(*)::int n from visit_month`).toEqual({ n: 30 })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 30 })
  // The 31st and later browsers are not recorded even on a later visit the same day.
  await recordVisit(sql, { ...V, ua: ua(34), now: T })
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 30 })
})

test('visitors already seen today keep counting after the source reaches the cap', async () => {
  for (let i = 0; i < 30; i++) await recordVisit(sql, { ...V, ua: ua(i), now: T })
  await recordVisit(sql, { ...V, ua: ua(0), now: T })
  expect(await one`select views from visit_day where visitor = (
    select visitor from visit_day order by views desc limit 1)`).toEqual({ views: 2 })
})

test('the cap is per source and per Taipei day', async () => {
  for (let i = 0; i < 31; i++) await recordVisit(sql, { ...V, ua: ua(i), now: T })
  await recordVisit(sql, { ...V, ip: '5.6.7.8', ua: 'UA-new', now: T })
  await recordVisit(sql, { ...V, ua: 'UA-next-day', now: new Date('2026-12-01T16:00:00Z') })
  expect(await one`select count(distinct visitor)::int n from visit_day where day='2026-12-01'`).toEqual({ n: 31 })
  expect(await one`select count(*)::int n from visit_day where day='2026-12-02'`).toEqual({ n: 1 })
})

test('the 40th view of a page type counts; the 41st is refused and recorded', async () => {
  for (let i = 0; i < 39; i++) await recordVisit(sql, { ...V, now: T })
  expect((await recordVisit(sql, { ...V, now: T })).outcome).toBe('counted')
  expect(await one`select views from visit_day`).toEqual({ views: 40 })
  expect(await refused()).toEqual([])
  expect((await recordVisit(sql, { ...V, now: T })).outcome).toBe('view_cap')
  expect(await one`select views from visit_day`).toEqual({ views: 40 })
  expect(await refused()).toEqual([{ day: '2026-12-01', reason: 'view_cap', count: 1 }])
  // Another page type and another day have their own 40.
  expect((await recordVisit(sql, { ...V, pageType: 'explore', now: T })).outcome).toBe('counted')
  expect((await recordVisit(sql, { ...V, now: new Date('2026-12-01T16:00:00Z') })).outcome).toBe('counted')
})

test('a day that already holds more than 40 views (old limit) is kept as it is', async () => {
  await recordVisit(sql, { ...V, now: T })
  await sql`update visit_day set views = 300`
  expect((await recordVisit(sql, { ...V, now: T })).outcome).toBe('view_cap')
  expect(await one`select views from visit_day`).toEqual({ views: 300 })
})

test('the 31st new browser of a network is refused and recorded', async () => {
  for (let i = 0; i < 30; i++) expect((await recordVisit(sql, { ...V, ua: ua(i), now: T })).outcome).toBe('counted')
  expect((await recordVisit(sql, { ...V, ua: ua(30), now: T })).outcome).toBe('new_visitor_cap')
  expect((await recordVisit(sql, { ...V, ua: ua(31), now: T })).outcome).toBe('new_visitor_cap')
  expect(await refused()).toEqual([{ day: '2026-12-01', reason: 'new_visitor_cap', count: 2 }])
})

test('a network stops at its daily total of views; another network and the next day do not', async () => {
  await recordVisit(sql, { ...V, now: T })
  await sql`update visit_network_day set views = ${MAX_NETWORK_VIEWS - 1}`
  expect((await recordVisit(sql, { ...V, now: T })).outcome).toBe('counted')
  expect((await recordVisit(sql, { ...V, now: T })).outcome).toBe('network_view_cap')
  // A browser not seen before is refused whole: it leaves no visitor code behind.
  expect((await recordVisit(sql, { ...V, ua: 'UA-other', now: T })).outcome).toBe('network_view_cap')
  expect(await one`select count(*)::int n from visitor_seen`).toEqual({ n: 1 })
  expect(await one`select sum(views)::int v from visit_day`).toEqual({ v: 2 })
  expect(await refused()).toEqual([{ day: '2026-12-01', reason: 'network_view_cap', count: 2 }])
  expect((await recordVisit(sql, { ...V, ip: '5.6.7.8', now: T })).outcome).toBe('counted')
  expect((await recordVisit(sql, { ...V, now: new Date('2026-12-01T16:00:00Z') })).outcome).toBe('counted')
})

test('the network total adds up every browser and page type, over a whole IPv6 /64', async () => {
  await recordVisit(sql, { ...V, ip: '2001:db8:1:2::1', now: T })
  await recordVisit(sql, { ...V, ip: '2001:db8:1:2::2', ua: 'UA2', pageType: 'explore', now: T })
  expect(await rows`select views from visit_network_day`).toEqual([{ views: 2 }])
})

test('60 simultaneous visits: exactly 40 count and 20 are recorded as refused', async () => {
  const out = await Promise.all(Array.from({ length: 60 }, () => recordVisit(sql, { ...V, now: T })))
  expect(out.filter((r) => r.outcome === 'counted')).toHaveLength(40)
  expect(await one`select count(*)::int n, sum(views)::int v from visit_day`).toEqual({ n: 1, v: 40 })
  expect(await refused()).toEqual([{ day: '2026-12-01', reason: 'view_cap', count: 20 }])
})

test('refusal and network rows hold no ip and no user-agent', async () => {
  for (let i = 0; i < 41; i++) await recordVisit(sql, { ...V, now: T })
  for (const t of ['visit_refused_daily', 'visit_network_day', 'rate_limit_event']) {
    const dump = JSON.stringify(await sql.unsafe(`select * from ${t}`))
    expect(dump).not.toContain('1.2.3.4')
    expect(dump).not.toContain('UA1')
  }
})

test('reports whether the daily rollup is still due', async () => {
  expect((await recordVisit(sql, { ...V, now: T })).rollupDue).toBe(true)
  await sql`insert into usage_rollup_run (day, ran_at) values ('2026-12-01', now())`
  expect((await recordVisit(sql, { ...V, now: T })).rollupDue).toBe(false)
})

const CHROME = (v: string) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/${v} Safari/537.36`
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0'
const codes = async () => ({
  day: (await one`select count(distinct visitor)::int n from visit_day`).n,
  month: (await one`select count(*)::int n from visit_month`).n,
  ever: (await one`select count(*)::int n from visitor_seen`).n,
})

test('IPv6 in the same /64 shares month and lifetime codes; another /64 does not', async () => {
  await recordVisit(sql, { ...V, ip: '2001:db8:1:2::aaaa', now: T })
  await recordVisit(sql, { ...V, ip: '2001:db8:1:2::bbbb', now: T })
  expect(await codes()).toEqual({ day: 2, month: 1, ever: 1 })
  await recordVisit(sql, { ...V, ip: '2001:db8:1:3::aaaa', now: T })
  expect(await codes()).toEqual({ day: 3, month: 2, ever: 2 })
})

test('a browser update keeps month and lifetime codes; the day code changes only with the UA', async () => {
  await recordVisit(sql, { ...V, ua: CHROME('130.0.6723.58'), now: T })
  await recordVisit(sql, { ...V, ua: CHROME('130.0.6723.58'), now: T })
  expect(await codes()).toEqual({ day: 1, month: 1, ever: 1 })
  await recordVisit(sql, { ...V, ua: CHROME('131.0.6778.86'), now: T })
  expect(await codes()).toEqual({ day: 2, month: 1, ever: 1 })
})

test('a different browser on the same network is a different visitor', async () => {
  await recordVisit(sql, { ...V, ua: CHROME('130'), now: T })
  await recordVisit(sql, { ...V, ua: FIREFOX, now: T })
  expect(await codes()).toEqual({ day: 2, month: 2, ever: 2 })
})

test('IPv4 is used as is', async () => {
  await recordVisit(sql, { ...V, ip: '1.2.3.4', now: T })
  await recordVisit(sql, { ...V, ip: '1.2.3.5', now: T })
  expect(await codes()).toEqual({ day: 2, month: 2, ever: 2 })
})

test('the new-visitor cap covers a whole IPv6 /64; another /64 has its own', async () => {
  for (let i = 0; i < 40; i++) await recordVisit(sql, { ...V, ip: `2001:db8:1:2::${(i + 1).toString(16)}`, ua: ua(i), now: T })
  expect(await one`select count(distinct visitor)::int n from visit_day`).toEqual({ n: 30 })
  await recordVisit(sql, { ...V, ip: '2001:db8:1:3::1', ua: ua(50), now: T })
  expect(await one`select count(distinct visitor)::int n from visit_day`).toEqual({ n: 31 })
})
