import 'server-only'
import type { Sql } from 'postgres'
import type { Locale } from '@/i18n/config'
import { normalizeIpForLongTerm } from '@/lib/server/client-info'
import { rateLimitCount, rateLimitHit } from '@/lib/server/rate-limit'
import { hmacHex } from '@/lib/server/secret'
import { taipeiDay } from '@/lib/server/taipei-time'
import { checkReport, type ReportInput } from './report-input'
import type { FieldError, ReportKind } from './types'

export type SubmitReportResult = { ok: true } | { ok: false; errors: FieldError[] } | { ok: 'dropped' }

// Per network (IP, IPv6 cut to /64), like the case form's network limits.
const NET_MAX_ATTEMPTS_PER_HOUR = 60
const NET_MAX_SUCCESS_PER_DAY = 10
// Across everyone, so a flood cannot fill the free database.
const ALL_MAX_SUCCESS_PER_DAY = 200
const HOUR_MS = 60 * 60 * 1000

export async function submitReport(
  sql: Sql,
  input: ReportInput,
  meta: { ip: string | null; now: Date; secret: string },
): Promise<SubmitReportResult> {
  const { now } = meta
  const day = taipeiDay(now)
  const netKey = hmacHex(meta.secret, ['report-net', day, meta.ip ? normalizeIpForLongTerm(meta.ip) : 'unknown'])
  const allKey = hmacHex(meta.secret, ['report-all', day])
  const dayStart = new Date(`${day}T00:00:00+08:00`)
  const limited = (code: 'rateLimit' | 'dailyLimit'): SubmitReportResult => ({
    ok: false,
    errors: [{ field: 'form', reason: 'rate_limit', code }],
  })

  // Locks (network, then site-wide) so concurrent requests cannot slip past the limits.
  return (await sql.begin(async (tx): Promise<SubmitReportResult> => {
    await tx`select pg_advisory_xact_lock(hashtext(${netKey}))`
    if ((await rateLimitCount(tx, 'report_net_attempt', netKey, new Date(now.getTime() - HOUR_MS))) >= NET_MAX_ATTEMPTS_PER_HOUR) {
      return limited('rateLimit')
    }
    await rateLimitHit(tx, 'report_net_attempt', netKey, now)

    const r = checkReport(input, now)
    if (r.ok !== true) return r

    if ((await rateLimitCount(tx, 'report_net', netKey, dayStart)) >= NET_MAX_SUCCESS_PER_DAY) return limited('dailyLimit')
    await tx`select pg_advisory_xact_lock(hashtext(${allKey}))`
    if ((await rateLimitCount(tx, 'report_all', allKey, dayStart)) >= ALL_MAX_SUCCESS_PER_DAY) return limited('dailyLimit')

    const v = r.value
    await tx`
      insert into error_report (created_at, locale, page_path, kind, message)
      values (${now}, ${v.locale}, ${v.path}, ${v.kind}, ${v.message})`
    await rateLimitHit(tx, 'report_net', netKey, now)
    await rateLimitHit(tx, 'report_all', allKey, now)
    return { ok: true }
  })) as SubmitReportResult
}

// Admin side.

export type ErrorReport = {
  id: number
  createdAt: string
  locale: Locale
  path: string | null
  kind: ReportKind
  message: string
  status: 'new' | 'done'
}

export const REPORTS_PER_PAGE = 30

export async function listReports(
  sql: Sql,
  f: { status: 'all' | 'new'; page: number },
): Promise<{ rows: ErrorReport[]; total: number }> {
  const status = f.status === 'all' ? null : f.status
  const page = Number.isInteger(f.page) && f.page > 1 ? f.page : 1
  const where = sql`where (${status}::text is null or status = ${status})`
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from error_report ${where}`
  const rows = await sql<(Omit<ErrorReport, 'createdAt'> & { created_at: Date })[]>`
    select id, created_at, locale, page_path as path, kind, message, status
    from error_report ${where}
    order by created_at desc, id desc
    limit ${REPORTS_PER_PAGE} offset ${(page - 1) * REPORTS_PER_PAGE}`
  return { total: n, rows: rows.map(({ created_at, ...r }) => ({ ...r, createdAt: created_at.toISOString() })) }
}

export async function countNewReports(sql: Sql): Promise<number> {
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from error_report where status = 'new'`
  return r.n
}

export async function markReportDone(sql: Sql, id: number): Promise<boolean> {
  return (await sql`update error_report set status = 'done' where id = ${id} returning id`).length > 0
}

export async function deleteReport(sql: Sql, id: number): Promise<boolean> {
  return (await sql`delete from error_report where id = ${id} returning id`).length > 0
}
