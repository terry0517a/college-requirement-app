// @vitest-environment node
import { getWriteSql } from '@/db/write-client'
import { SESSION_COOKIE, createSessionToken } from '@/lib/admin/session'

const refresh = vi.fn()
const session = { value: undefined as string | undefined }
vi.mock('next/cache', () => ({ refresh: () => refresh() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n === SESSION_COOKIE && session.value ? { value: session.value } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`)
  },
}))

import { deleteReportAction, markReportDoneAction } from './actions'

const sql = getWriteSql()!
const add = async () =>
  (await sql<{ id: number }[]>`insert into error_report (locale, kind, message) values ('zh', 'other', 'x') returning id`)[0].id
const rows = async (id: number) => (await sql`select status from error_report where id = ${id}`).map((r) => r.status)

beforeEach(async () => {
  await sql`delete from error_report`
  refresh.mockClear()
  session.value = createSessionToken(process.env.APP_SECRET!, process.env.ADMIN_PASSWORD!, new Date())
})
afterAll(async () => {
  await sql`delete from error_report`
  await sql.end()
})

test('mark done, then delete; the list is refreshed each time', async () => {
  const id = await add()
  await markReportDoneAction(id)
  expect(await rows(id)).toEqual(['done'])
  await deleteReportAction(id)
  expect(await rows(id)).toEqual([])
  expect(refresh).toHaveBeenCalledTimes(2)
})

test('without a session, or with a forged id, nothing changes', async () => {
  const id = await add()
  for (const bad of [0, -1, '1', null]) await markReportDoneAction(bad as never)
  session.value = undefined
  await expect(markReportDoneAction(id)).rejects.toThrow('REDIRECT:/admin/login')
  await expect(deleteReportAction(id)).rejects.toThrow('REDIRECT:/admin/login')
  expect(await rows(id)).toEqual(['new'])
  expect(refresh).not.toHaveBeenCalled()
})
