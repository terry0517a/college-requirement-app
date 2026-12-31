// @vitest-environment node
import { sql as ownerSql } from '@/db/client'
import { getWriteSql } from '@/db/write-client'

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7', 'user-agent': 'report-actions-test' }),
}))
import { submitReportAction } from './actions'

const sql = getWriteSql()!
const idle = { status: 'idle' } as const
const env = { ...process.env }
function form(over: Record<string, string> = {}): FormData {
  const f = new FormData()
  const base = { locale: 'en', path: '/en/schools/1', kind: 'number', message: 'The fee looks wrong', website: '', startedAt: String(Date.now() - 60_000) }
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v)
  return f
}
async function clean() {
  await sql`delete from error_report`
  await sql`delete from rate_limit_event`
}
beforeEach(clean)
afterEach(() => {
  process.env.APP_SECRET = env.APP_SECRET
})
afterAll(async () => {
  await clean()
  await sql.end()
})

test('stores a report and says done', async () => {
  expect(await submitReportAction(idle, form())).toEqual({ status: 'done' })
  expect([...(await sql`select locale, page_path, kind, message, status from error_report`)]).toEqual([
    { locale: 'en', page_path: '/en/schools/1', kind: 'number', message: 'The fee looks wrong', status: 'new' },
  ])
})

test('a refused message comes back with its reason; the trap field looks like success; neither is stored', async () => {
  expect(await submitReportAction(idle, form({ message: 'mail me: a@example.com' }))).toEqual({
    status: 'error', errors: [{ field: 'message', reason: 'contact', code: 'contact_email' }],
  })
  expect(await submitReportAction(idle, form({ website: 'x' }))).toEqual({ status: 'done' })
  expect(await sql`select 1 from error_report`).toHaveLength(0)
})

test('without the app secret the form reports unavailable; a database error logs only its name', async () => {
  delete process.env.APP_SECRET
  expect(await submitReportAction(idle, form())).toEqual({ status: 'unavailable' })
  process.env.APP_SECRET = env.APP_SECRET
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  // Only the owner may rename a table; the write role may not.
  await ownerSql`alter table error_report rename to error_report_x`
  try {
    expect(await submitReportAction(idle, form({ message: 'secret text' }))).toEqual({ status: 'unavailable' })
    expect(log.mock.calls).toEqual([['report: submit failed', 'PostgresError']])
  } finally {
    await ownerSql`alter table error_report_x rename to error_report`
    log.mockRestore()
  }
})
