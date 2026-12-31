import { sql as readSql } from '@/db/client'
import { getWriteSql } from '@/db/write-client'
import { approveCase, caseSummary, countOpenOnDay, deleteCase, hideCasesOfDay, listAdminCases, setCaseStatus } from './admin'

const sql = getWriteSql()!
const NOW = new Date('2026-12-01T02:00:00Z') // Taipei 2026-12-01

async function clean() {
  await sql`delete from case_submission where id > 9100`
  await sql`delete from submission_rejection_daily`
  await sql`update case_submission set status = 'hidden', status_changed_at = null where id = 9003`
  await sql`update case_submission set status = 'published', status_changed_at = null where id in (9001, 9002)`
  await sql`update site_counter set value = 3 where key = 'cases_submitted'`
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})

const ids = (r: { rows: { id: number }[] }) => r.rows.map((x) => x.id).sort()
const publicIds = async () =>
  // Read through the public (web_reader) connection: that is what visitors see.
  (await readSql<{ id: number }[]>`select id from case_public where id between 9001 and 9003`).map((r) => r.id).sort()

test('list filters by status and school name, 30 per page', async () => {
  expect(ids(await listAdminCases(sql, { status: 'all', q: '', page: 1 }))).toEqual([9001, 9002, 9003])
  expect(ids(await listAdminCases(sql, { status: 'hidden', q: '', page: 1 }))).toEqual([9003])
  expect(ids(await listAdminCases(sql, { status: 'published', q: '', page: 1 }))).toEqual([9001, 9002])
  expect(ids(await listAdminCases(sql, { status: 'all', q: '臺灣大學', page: 1 }))).toEqual([9001, 9003])
  expect(ids(await listAdminCases(sql, { status: 'all', q: 'stanford', page: 1 }))).toEqual([9002])
  expect(ids(await listAdminCases(sql, { status: 'all', q: '%', page: 1 }))).toEqual([])

  const r = await listAdminCases(sql, { status: 'all', q: 'Stanford', page: 1 })
  expect(r.total).toBe(1)
  expect(r.rows[0]).toMatchObject({
    id: 9002,
    institutionId: 10,
    institutionName: 'Stanford University',
    programName: null,
    status: 'published',
    majorText: 'Computer Science',
    story: 'Strong application, but not this year.',
  })

  // Paging: 35 extra rows → newest first, 30 then the rest.
  await sql`
    insert into case_submission (institution_id, apply_year, channel, result, story, status, manage_token_hash, content_hash, created_at)
    select 1, 115, 'tw_apply', 'admitted', 's' || n, 'published', md5('t' || n) || md5('u' || n), md5('c' || n) || md5('d' || n),
           '2026-11-10 00:00:00+00'::timestamptz + n * interval '1 minute'
    from generate_series(1, 35) n`
  const p1 = await listAdminCases(sql, { status: 'all', q: '', page: 1 })
  const p2 = await listAdminCases(sql, { status: 'all', q: '', page: 2 })
  expect(p1.total).toBe(38)
  expect(p1.rows).toHaveLength(30)
  expect(p2.rows).toHaveLength(8)
  expect(new Set([...p1.rows, ...p2.rows].map((x) => x.id)).size).toBe(38)
  expect(p2.rows.at(-1)!.id).toBe(9001)
})

test('hide then restore toggles visibility in case_public', async () => {
  expect(await publicIds()).toEqual([9001, 9002])
  expect(await setCaseStatus(sql, 9001, 'hidden', NOW)).toBe(true)
  expect(await publicIds()).toEqual([9002])
  expect(await setCaseStatus(sql, 9003, 'published', NOW)).toBe(true)
  expect(await publicIds()).toEqual([9002, 9003])
  expect(await setCaseStatus(sql, 9001, 'published', NOW)).toBe(true)
  expect(await publicIds()).toEqual([9001, 9002, 9003])
  expect(await setCaseStatus(sql, 99999, 'hidden', NOW)).toBe(false)
  const [r] = await sql`select status_changed_at at time zone 'UTC' as t from case_submission where id = 9001`
  expect(new Date(r.t + 'Z').getTime()).toBe(NOW.getTime())
})

// Inserts a case at a moment and returns its id.
let k = 0
async function add(status: string, at: string): Promise<number> {
  const u = `admin-test-${++k}`
  const [r] = await sql<{ id: number }[]>`
    insert into case_submission (institution_id, apply_year, channel, result, story, status, manage_token_hash, content_hash, created_at)
    values (4, 115, 'tw_apply', 'admitted', ${u}, ${status}, md5(${u}) || md5(${u + 'a'}), md5(${u + 'b'}) || md5(${u + 'c'}), ${at})
    returning id`
  return r.id
}

test('the pending list is oldest first; the other lists stay newest first', async () => {
  const late = await add('pending', '2026-11-20T00:00:00Z')
  const early = await add('pending', '2026-11-10T00:00:00Z')
  const r = await listAdminCases(sql, { status: 'pending', q: '', page: 1 })
  expect(r.total).toBe(2)
  expect(r.rows.map((x) => [x.id, x.status])).toEqual([[early, 'pending'], [late, 'pending']])
  expect((await listAdminCases(sql, { status: 'published', q: '', page: 1 })).rows.map((x) => x.id)).toEqual([9002, 9001])
  expect((await caseSummary(sql, NOW)).pending).toBe(2)
})

test('approving publishes a pending case only: a stale click cannot bring back one that was taken down', async () => {
  const id = await add('pending', '2026-11-20T00:00:00Z')
  expect(await approveCase(sql, id, NOW)).toBe(true)
  expect(await readSql`select 1 from case_public where id = ${id}`).toHaveLength(1)
  expect(await approveCase(sql, 9003, NOW)).toBe(false)
  expect(await publicIds()).toEqual([9001, 9002])
})

test('taking down a day hides every open case of that Taipei day and nothing else', async () => {
  // 2026-06-15 in Taipei runs from 06-14T16:00Z to 06-15T16:00Z.
  const before = await add('published', '2026-06-14T15:59:59Z')
  const first = await add('pending', '2026-06-14T16:00:00Z')
  const last = await add('published', '2026-06-15T15:59:59Z')
  const hidden = await add('hidden', '2026-06-15T01:00:00Z')
  const after = await add('pending', '2026-06-15T16:00:00Z')
  expect(await countOpenOnDay(sql, '2026-06-15')).toEqual({ pending: 1, published: 1 })
  expect((await listAdminCases(sql, { status: 'all', q: '', page: 1, day: '2026-06-15' })).rows.map((x) => x.id)).toEqual([last, hidden, first])
  expect(await hideCasesOfDay(sql, '2026-06-15', NOW)).toBe(2)
  expect(await countOpenOnDay(sql, '2026-06-15')).toEqual({ pending: 0, published: 0 })
  const rows = await sql`select id, status, status_changed_at as t from case_submission where institution_id = 4 order by id`
  expect(rows.map((r) => [r.id, r.status])).toEqual([[before, 'published'], [first, 'hidden'], [last, 'hidden'], [hidden, 'hidden'], [after, 'pending']])
  expect(rows[3].t).toBeNull()
})

test('summary counts published, hidden, ever-submitted and 30-day rejections', async () => {
  await sql`insert into submission_rejection_daily (day, reason, count) values
    ('2026-10-27', 'contact', 7),
    ('2026-11-02', 'ad', 4),
    ('2026-11-03', 'contact', 2),
    ('2026-12-01', 'contact', 3),
    ('2026-12-01', 'honeypot', 1),
    ('2026-12-02', 'ad', 50)`
  const s = await caseSummary(sql, NOW)
  expect(s.published).toBe(2)
  expect(s.hidden).toBe(1)
  expect(s.submittedEver).toBe(3)
  // 35 days ago (10-27) and tomorrow (12-02) are excluded; the 30-day window starts 11-02.
  expect(s.rejected30d).toEqual([
    { reason: 'contact', count: 5 },
    { reason: 'ad', count: 4 },
    { reason: 'honeypot', count: 1 },
  ])
})

test('ever-submitted does not drop when a case is deleted', async () => {
  const [{ id }] = await sql<{ id: number }[]>`
    insert into case_submission (institution_id, apply_year, channel, result, story, manage_token_hash, content_hash)
    values (1, 115, 'tw_apply', 'admitted', 'to delete', repeat('d', 64), repeat('e', 64)) returning id`
  expect(await deleteCase(sql, id)).toBe(true)
  expect(await deleteCase(sql, id)).toBe(false)
  const s = await caseSummary(sql, NOW)
  expect(s.published).toBe(2)
  expect(s.submittedEver).toBe(3)
})
