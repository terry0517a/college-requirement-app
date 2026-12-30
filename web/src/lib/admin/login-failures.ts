import 'server-only'
import type { Sql } from 'postgres'

const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_DAYS = 90

// Refused logins are counted per minute, so the table stays small however many attempts
// arrive. Nothing about who tried is stored.
export async function recordLoginFailure(sql: Sql, now: Date): Promise<void> {
  const minute = new Date(Math.floor(now.getTime() / 60_000) * 60_000)
  await sql`
    insert into admin_login_failure as f (minute, count) values (${minute}, 1)
    on conflict (minute) do update set count = f.count + 1`
}

export async function loginFailuresLastDay(sql: Sql, now: Date): Promise<{ count: number; last: Date | null }> {
  const [r] = await sql<{ n: number; last: Date | null }[]>`
    select coalesce(sum(count), 0)::int as n, max(minute) as last from admin_login_failure
    where minute > ${new Date(now.getTime() - DAY_MS)} and minute <= ${now}`
  return { count: r.n, last: r.last }
}

export async function pruneLoginFailures(sql: Sql, now: Date): Promise<void> {
  await sql`delete from admin_login_failure where minute < ${new Date(now.getTime() - KEEP_DAYS * DAY_MS)}`
}
