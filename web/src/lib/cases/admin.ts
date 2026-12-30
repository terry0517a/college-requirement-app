import 'server-only'
import type { Sql } from 'postgres'
import { taipeiDay, addDays } from '@/lib/server/taipei-time'
import type { CaseStatus, CleanCase, Scores } from './types'

export type AdminCase = CleanCase & {
  id: number
  status: CaseStatus
  createdAt: string
  institutionName: string
  programName: string | null
}

export const ADMIN_PAGE_SIZE = 30

type Row = {
  id: number
  institution_id: number
  program_id: number | null
  major_text: string | null
  apply_year: number
  channel: AdminCase['channel']
  result: AdminCase['result']
  scores: Scores
  projects_text: string | null
  experiences_text: string | null
  story: string | null
  status: CaseStatus
  created_at: Date
  iname: string
  pname: string | null
}

// [start, end) of a Taipei day (YYYY-MM-DD).
function dayRange(day: string): [Date, Date] {
  return [new Date(`${day}T00:00:00+08:00`), new Date(`${addDays(day, 1)}T00:00:00+08:00`)]
}

export async function listAdminCases(
  sql: Sql,
  f: { status: 'all' | CaseStatus; q: string; page: number; day?: string | null },
): Promise<{ rows: AdminCase[]; total: number }> {
  const status = f.status === 'all' ? null : f.status
  const q = f.q.trim()
  const like = q === '' ? null : `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const page = Number.isInteger(f.page) && f.page > 1 ? f.page : 1
  const [from, to] = f.day ? dayRange(f.day) : [null, null]
  // The review queue is worked through from the longest wait; everything else is newest first.
  const order = f.status === 'pending' ? sql`c.created_at, c.id` : sql`c.created_at desc, c.id desc`
  const where = sql`
    where (${status}::text is null or c.status = ${status})
      and (${from}::timestamptz is null or (c.created_at >= ${from} and c.created_at < ${to}))
      and (${like}::text is null or i.name_zh ilike ${like} or i.name_en ilike ${like}
           or p.name_zh ilike ${like} or p.name_en ilike ${like} or c.major_text ilike ${like})`
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from case_submission c
    join institution i on i.id = c.institution_id
    left join program p on p.id = c.program_id ${where}`
  const rows = await sql<Row[]>`
    select c.id, c.institution_id, c.program_id, c.major_text, c.apply_year, c.channel, c.result, c.scores,
           c.projects_text, c.experiences_text, c.story, c.status, c.created_at,
           coalesce(i.name_zh, i.name_en) as iname, coalesce(p.name_zh, p.name_en) as pname
    from case_submission c
    join institution i on i.id = c.institution_id
    left join program p on p.id = c.program_id ${where}
    order by ${order}
    limit ${ADMIN_PAGE_SIZE} offset ${(page - 1) * ADMIN_PAGE_SIZE}`
  return {
    total: n,
    rows: rows.map((r) => ({
      id: r.id,
      institutionId: r.institution_id,
      programId: r.program_id,
      majorText: r.major_text,
      applyYear: r.apply_year,
      channel: r.channel,
      result: r.result,
      scores: r.scores,
      projectsText: r.projects_text,
      experiencesText: r.experiences_text,
      story: r.story,
      status: r.status,
      createdAt: r.created_at.toISOString(),
      institutionName: r.iname,
      programName: r.pname,
    })),
  }
}

export async function setCaseStatus(sql: Sql, id: number, status: CaseStatus, now: Date): Promise<boolean> {
  const r = await sql`update case_submission set status = ${status}, status_changed_at = ${now} where id = ${id} returning id`
  return r.length > 0
}

// Only a waiting case can be approved, so a click on an old page cannot bring back a case
// that was taken down in the meantime (that is what restore is for).
export async function approveCase(sql: Sql, id: number, now: Date): Promise<boolean> {
  const r = await sql`
    update case_submission set status = 'published', status_changed_at = ${now}
    where id = ${id} and status = 'pending' returning id`
  return r.length > 0
}

/** Cases submitted on a Taipei day that are not taken down yet. */
export async function countOpenOnDay(sql: Sql, day: string): Promise<{ pending: number; published: number }> {
  const [from, to] = dayRange(day)
  const [r] = await sql<{ pending: number; published: number }[]>`
    select count(*) filter (where status = 'pending')::int as pending,
           count(*) filter (where status = 'published')::int as published
    from case_submission where created_at >= ${from} and created_at < ${to}`
  return { pending: r.pending, published: r.published }
}

/** Takes down everything submitted on a Taipei day (waiting or public); returns how many. */
export async function hideCasesOfDay(sql: Sql, day: string, now: Date): Promise<number> {
  const [from, to] = dayRange(day)
  const r = await sql`
    update case_submission set status = 'hidden', status_changed_at = ${now}
    where created_at >= ${from} and created_at < ${to} and status <> 'hidden' returning id`
  return r.length
}

export async function deleteCase(sql: Sql, id: number): Promise<boolean> {
  const r = await sql`delete from case_submission where id = ${id} returning id`
  return r.length > 0
}

export async function caseSummary(
  sql: Sql,
  now: Date,
): Promise<{ pending: number; published: number; hidden: number; submittedEver: number; rejected30d: { reason: string; count: number }[] }> {
  const today = taipeiDay(now)
  const since = addDays(today, -29)
  const [c] = await sql<{ pending: number; published: number; hidden: number }[]>`
    select count(*) filter (where status = 'pending')::int as pending,
           count(*) filter (where status = 'published')::int as published,
           count(*) filter (where status = 'hidden')::int as hidden
    from case_submission`
  const [ever] = await sql<{ v: string }[]>`select value::text as v from site_counter where key = 'cases_submitted'`
  const rej = await sql<{ reason: string; count: number }[]>`
    select reason, sum(count)::int as count from submission_rejection_daily
    where day >= ${since} and day <= ${today}
    group by reason order by sum(count) desc, reason`
  return {
    pending: c.pending,
    published: c.published,
    hidden: c.hidden,
    submittedEver: Number(ever?.v ?? 0),
    rejected30d: rej.map((r) => ({ reason: r.reason, count: r.count })),
  }
}
