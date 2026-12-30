// @vitest-environment node
import { getWriteSql } from '@/db/write-client'
import { countNewReports, deleteReport, listReports, markReportDone, submitReport } from './report'
import type { ReportInput } from './report-input'

const sql = getWriteSql()!
const NOW = new Date('2026-12-01T02:00:00Z')
const meta = { ip: '1.2.3.4', now: NOW, secret: process.env.APP_SECRET! }
const good: ReportInput = {
  locale: 'zh',
  path: '/zh/programs/101',
  kind: 'number',
  message: '學測篩選的級分和簡章不一樣',
  website: '',
  startedAt: String(NOW.getTime() - 20000),
}
async function clean() {
  await sql`delete from error_report`
  await sql`delete from rate_limit_event`
}
beforeEach(clean)
afterAll(async () => {
  await clean()
  await sql.end()
})
const stored = async () => (await sql<{ n: number }[]>`select count(*)::int as n from error_report`)[0].n

test('a report is stored as new, with nothing about the sender', async () => {
  expect(await submitReport(sql, good, meta)).toEqual({ ok: true })
  const rows = await sql`select locale, page_path, kind, message, status from error_report`
  expect([...rows]).toEqual([{ locale: 'zh', page_path: '/zh/programs/101', kind: 'number', message: good.message, status: 'new' }])
  const dump = JSON.stringify([await sql`select * from error_report`, await sql`select * from rate_limit_event`])
  expect(dump).not.toContain('1.2.3.4')
})

test('contact details are refused with the reason, and nothing is stored', async () => {
  expect(await submitReport(sql, { ...good, message: '請打 0912345678' }, meta)).toEqual({
    ok: false,
    errors: [{ field: 'message', reason: 'contact', code: 'contact_phone' }],
  })
  expect(await stored()).toBe(0)
})

test('a filled trap field is dropped without storing', async () => {
  expect(await submitReport(sql, { ...good, website: 'http://spam' }, meta)).toEqual({ ok: 'dropped' })
  expect(await stored()).toBe(0)
})

test('one network may send 10 reports a Taipei day', async () => {
  for (let i = 0; i < 10; i++) {
    expect((await submitReport(sql, { ...good, message: `第 ${i} 件` }, meta)).ok).toBe(true)
  }
  const limited = { ok: false, errors: [{ field: 'form', reason: 'rate_limit', code: 'dailyLimit' }] }
  expect(await submitReport(sql, good, meta)).toEqual(limited)
  expect((await submitReport(sql, good, { ...meta, ip: '5.6.7.8' })).ok).toBe(true)
  const next = new Date('2026-12-01T16:00:00Z') // midnight in Taipei
  expect((await submitReport(sql, { ...good, startedAt: String(next.getTime() - 20000) }, { ...meta, now: next })).ok).toBe(true)
})

test('simultaneous reports cannot slip past the daily limit', async () => {
  const r = await Promise.all(Array.from({ length: 14 }, (_, i) => submitReport(sql, { ...good, message: `同時 ${i}` }, meta)))
  expect(r.filter((x) => x.ok === true)).toHaveLength(10)
  expect(await stored()).toBe(10)
})

test('repeated bad attempts from one network stop at 60 an hour', async () => {
  for (let i = 0; i < 60; i++) await submitReport(sql, { ...good, kind: 'nope' }, meta)
  expect(await submitReport(sql, good, meta)).toEqual({
    ok: false,
    errors: [{ field: 'form', reason: 'rate_limit', code: 'rateLimit' }],
  })
})

test('admin side: newest first, mark done, delete, count of new', async () => {
  for (const [i, message] of ['first', 'second', 'third'].entries()) {
    const now = new Date(NOW.getTime() + i * 60_000)
    await submitReport(sql, { ...good, message }, { ...meta, now })
  }
  const all = await listReports(sql, { status: 'all', page: 1 })
  expect(all.total).toBe(3)
  expect(all.rows.map((r) => r.message)).toEqual(['third', 'second', 'first'])
  expect(await countNewReports(sql)).toBe(3)
  expect(await markReportDone(sql, all.rows[0].id)).toBe(true)
  expect(await countNewReports(sql)).toBe(2)
  expect((await listReports(sql, { status: 'new', page: 1 })).rows.map((r) => r.message)).toEqual(['second', 'first'])
  expect(await deleteReport(sql, all.rows[1].id)).toBe(true)
  expect(await deleteReport(sql, all.rows[1].id)).toBe(false)
  expect((await listReports(sql, { status: 'all', page: 1 })).rows.map((r) => [r.message, r.status])).toEqual([['third', 'done'], ['first', 'new']])
})
