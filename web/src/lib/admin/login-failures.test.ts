import { getWriteSql } from '@/db/write-client'
import { loginFailuresLastDay, recordLoginFailure } from './login-failures'

const sql = getWriteSql()!
beforeEach(() => sql`delete from admin_login_failure`)
afterAll(async () => {
  await sql`delete from admin_login_failure`
  await sql.end()
})

test('counts the last 24 hours and keeps one row per minute', async () => {
  const now = new Date('2026-12-02T03:00:30Z')
  expect(await loginFailuresLastDay(sql, now)).toEqual({ count: 0, last: null })
  await recordLoginFailure(sql, new Date('2026-12-01T03:00:10Z'))
  await recordLoginFailure(sql, new Date('2026-12-01T03:01:10Z'))
  await recordLoginFailure(sql, new Date('2026-12-02T03:00:05Z'))
  await recordLoginFailure(sql, new Date('2026-12-02T03:00:20Z'))
  expect(await loginFailuresLastDay(sql, now)).toEqual({ count: 3, last: new Date('2026-12-02T03:00:00Z') })
  expect(await sql`select 1 from admin_login_failure`).toHaveLength(3)
})
