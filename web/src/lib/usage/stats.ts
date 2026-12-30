import 'server-only'
import type { Sql } from 'postgres'
import { addDays, taipeiDay, taipeiMonth } from '@/lib/server/taipei-time'
import { countingNotes } from './notes'
import { rollupUsage } from './rollup'

export type UsageStats = {
  since: string | null
  lifetime: { visitors: number; visits: number; views: number; countries: number }
  today: { visitors: number; views: number }
  yesterday: { visitors: number; views: number }
  last7: { visits: number; views: number }
  last30: { visits: number; views: number }
  daily: { day: string; visitors: number; views: number }[]
  allDaily: { day: string; visitors: number; views: number }[]
  monthly: { month: string; visitors: number; views: number }[]
  pages: { pageType: string; views: number }[]
  countries: { country: string | null; visitors: number }[]
  visitorRows: number
  // Visits a limit refused, newest day first. Never part of the totals above.
  refused: { day: string; newVisitor: number; views: number; networkViews: number; total: number }[]
  refusedSince: string | null
}

type Day = { day: string; visitors: number; views: number }

function fill(from: string, to: string, byDay: Map<string, Day>): Day[] {
  const out: Day[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(byDay.get(d) ?? { day: d, visitors: 0, views: 0 })
  return out
}

function sum(days: Day[]) {
  return days.reduce((a, d) => ({ visits: a.visits + d.visitors, views: a.views + d.views }), { visits: 0, views: 0 })
}

// Rolled-up days (before today) come from usage_daily; today comes live from visit_day.
// rollupUsage runs first, so the two never overlap; the queries also filter by day to
// keep that true even if a stray row exists.
export async function getUsageStats(sql: Sql, now: Date): Promise<UsageStats> {
  await rollupUsage(sql, now)
  const today = taipeiDay(now)
  const month = taipeiMonth(now)
  const start30 = addDays(today, -29)

  return sql.begin('isolation level repeatable read read only', async (tx) => {
    const [seen] = await tx<{ since: string | null; rows: number; countries: number }[]>`
      select min(first_day)::text as since, count(*)::int as rows,
             count(distinct country)::int as countries
      from visitor_seen`
    const past = await tx<{ day: string; visitors: number; views: number }[]>`
      select day::text as day, visitors, views from usage_daily
      where page_type = 'all' and day < ${today} order by day`
    const [live] = await tx<{ visitors: number; views: number }[]>`
      select count(distinct visitor)::int as visitors, coalesce(sum(views), 0)::float8 as views
      from visit_day where day = ${today}`
    const monthsPast = await tx<{ month: string; visitors: number }[]>`
      select month::text as month, visitors from usage_monthly where month < ${month}`
    const [liveMonth] = await tx<{ visitors: number }[]>`
      select count(distinct visitor)::int as visitors from visit_month where month = ${month}`
    const monthViews = await tx<{ month: string; views: number }[]>`
      select to_char(day, 'YYYY-MM') as month, sum(views)::float8 as views
      from usage_daily where page_type = 'all' and day < ${today} group by 1`
    const pageRows = await tx<{ page_type: string; views: number }[]>`
      select page_type, sum(views)::float8 as views from (
        select page_type, views from usage_daily
          where page_type <> 'all' and day >= ${start30} and day < ${today}
        union all
        select page_type, views from visit_day where day = ${today} and page_type <> 'all'
      ) t group by page_type order by views desc, page_type limit 10`
    const countryRows = await tx<{ country: string | null; visitors: number }[]>`
      select country, count(*)::int as visitors from visitor_seen
      group by country order by visitors desc, country nulls last`

    const refused = await tx<UsageStats['refused']>`
      select day::text as day,
             coalesce(sum(count) filter (where reason = 'new_visitor_cap'), 0)::int as "newVisitor",
             coalesce(sum(count) filter (where reason = 'view_cap'), 0)::int as views,
             coalesce(sum(count) filter (where reason = 'network_view_cap'), 0)::int as "networkViews",
             sum(count)::int as total
      from visit_refused_daily group by day order by day desc`
    const [guards] = await tx<{ since: string | null }[]>`select min(day)::text as since from usage_rollup_run`

    const todayRow: Day = { day: today, visitors: live.visitors, views: Number(live.views) }
    const byDay = new Map<string, Day>()
    for (const r of past) byDay.set(r.day, { day: r.day, visitors: r.visitors, views: Number(r.views) })
    byDay.set(today, todayRow)

    const daily = fill(start30, today, byDay)
    const allDaily = seen.since ? fill(seen.since, today, byDay) : []
    const total = sum([...byDay.values()])

    const months = new Map<string, { month: string; visitors: number; views: number }>()
    for (const m of monthsPast) months.set(m.month, { month: m.month, visitors: m.visitors, views: 0 })
    for (const m of monthViews) {
      const e = months.get(m.month) ?? { month: m.month, visitors: 0, views: 0 }
      e.views += Number(m.views)
      months.set(m.month, e)
    }
    const cur = months.get(month) ?? { month, visitors: 0, views: 0 }
    cur.visitors = liveMonth.visitors
    cur.views += todayRow.views
    months.set(month, cur)

    return {
      since: seen.since,
      lifetime: { visitors: seen.rows, visits: total.visits, views: total.views, countries: seen.countries },
      today: { visitors: todayRow.visitors, views: todayRow.views },
      yesterday: (({ visitors, views }) => ({ visitors, views }))(byDay.get(addDays(today, -1)) ?? { visitors: 0, views: 0 }),
      last7: sum(daily.slice(-7)),
      last30: sum(daily),
      daily,
      allDaily,
      monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
      pages: pageRows.map((r) => ({ pageType: r.page_type, views: Number(r.views) })),
      countries: countryRows,
      visitorRows: seen.rows,
      refused: refused.map((r) => ({ ...r })),
      refusedSince: guards.since,
    }
  })
}

// The mean of the finished days among the last 30, from the first counted day on. Null
// before one full day has passed. One decimal.
export function averageDailyVisitors(s: Pick<UsageStats, 'daily' | 'since'>): { days: number; average: number } | null {
  const since = s.since
  if (since === null) return null
  const days = s.daily.slice(0, -1).filter((d) => d.day >= since)
  if (days.length === 0) return null
  return { days: days.length, average: Math.round((sum(days).visits / days.length) * 10) / 10 }
}

function cell(v: string | number | null): string {
  const s = v === null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// UTF-8 with a BOM so Excel reads it correctly. Six sections, each with a title line.
export function usageCsv(s: UsageStats, cases: { submittedEver: number; published: number } | null): string {
  const row = (...v: (string | number | null)[]) => v.map(cell).join(',')
  const lines: string[] = [
    'summary',
    row('item', 'value'),
    row('since', s.since),
    row('lifetime_visitors', s.lifetime.visitors),
    row('lifetime_visits', s.lifetime.visits),
    row('lifetime_views', s.lifetime.views),
    row('countries', s.lifetime.countries),
    ...(cases ? [row('cases_submitted', cases.submittedEver), row('cases_published', cases.published)] : []),
    row('not_counted_recorded_since', s.refusedSince),
    '',
    'notes',
    ...countingNotes('zh', s.refusedSince).map((t) => row(t)),
    ...countingNotes('en', s.refusedSince).map((t) => row(t)),
    '',
    'daily',
    row('day', 'visitors', 'views'),
    ...s.allDaily.map((d) => row(d.day, d.visitors, d.views)),
    '',
    'not_counted',
    row('day', 'new_visitor_cap', 'view_cap', 'network_view_cap', 'total'),
    ...s.refused.map((r) => row(r.day, r.newVisitor, r.views, r.networkViews, r.total)),
    '',
    'monthly',
    row('month', 'visitors', 'views'),
    ...s.monthly.map((m) => row(m.month, m.visitors, m.views)),
    '',
    'countries',
    row('country', 'visitors'),
    ...s.countries.map((c) => row(c.country, c.visitors)),
  ]
  return '\uFEFF' + lines.join('\n') + '\n'
}
