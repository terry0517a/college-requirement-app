// @vitest-environment node
import { getWriteSql } from '@/db/write-client'
import { SESSION_COOKIE, createSessionToken } from '@/lib/admin/session'

const updateTag = vi.fn()
const session = { value: undefined as string | undefined }
vi.mock('next/cache', () => ({ updateTag: (t: string) => updateTag(t) }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n === SESSION_COOKIE && session.value ? { value: session.value } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`)
  },
}))

import { approveCaseAction, hideDayAction } from './actions'

const sql = getWriteSql()!
let k = 0
async function add(status: string, at: string): Promise<number> {
  const u = `admin-actions-${++k}`
  const [r] = await sql<{ id: number }[]>`
    insert into case_submission (institution_id, apply_year, channel, result, story, status, manage_token_hash, content_hash, created_at)
    values (4, 115, 'tw_apply', 'admitted', ${u}, ${status}, md5(${u}) || md5(${u + 'a'}), md5(${u + 'b'}) || md5(${u + 'c'}), ${at})
    returning id`
  return r.id
}
const statusOf = async (id: number) => (await sql`select status from case_submission where id = ${id}`)[0].status
const clean = () => sql`delete from case_submission where id > 9100`

beforeEach(async () => {
  await clean()
  updateTag.mockClear()
  session.value = createSessionToken(process.env.APP_SECRET!, process.env.ADMIN_PASSWORD!, new Date())
})
afterAll(async () => {
  await clean()
  await sql.end()
})

test('approve publishes the case and refreshes the public pages', async () => {
  const id = await add('pending', '2026-06-15T01:00:00Z')
  await approveCaseAction(id)
  expect(await statusOf(id)).toBe('published')
  expect(updateTag).toHaveBeenCalledWith('cases')
})

test('taking down a day hides its open cases and refreshes the public pages', async () => {
  const a = await add('pending', '2026-06-15T01:00:00Z')
  const b = await add('published', '2026-06-15T02:00:00Z')
  const other = await add('published', '2026-06-16T02:00:00Z')
  await hideDayAction('2026-06-15')
  expect([await statusOf(a), await statusOf(b), await statusOf(other)]).toEqual(['hidden', 'hidden', 'published'])
  expect(updateTag).toHaveBeenCalledWith('cases')
})

test('without a session both actions redirect to login and change nothing', async () => {
  const id = await add('pending', '2026-06-15T01:00:00Z')
  session.value = undefined
  await expect(approveCaseAction(id)).rejects.toThrow('REDIRECT:/admin/login')
  await expect(hideDayAction('2026-06-15')).rejects.toThrow('REDIRECT:/admin/login')
  expect(await statusOf(id)).toBe('pending')
  expect(updateTag).not.toHaveBeenCalled()
})

test('forged arguments are ignored', async () => {
  const id = await add('pending', '2026-06-15T01:00:00Z')
  for (const bad of [0, -1, 1.5, '1', null, 2 ** 40]) await approveCaseAction(bad as never)
  for (const bad of ['', '2026-6-15', '2026-02-31', '2026-06-15; drop', null, ['2026-06-15']]) await hideDayAction(bad as never)
  expect(await statusOf(id)).toBe('pending')
  expect(updateTag).not.toHaveBeenCalled()
})
