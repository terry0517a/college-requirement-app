// @vitest-environment node
import { getWriteSql } from '@/db/write-client'

const set = vi.fn()
const del = vi.fn()
let ip = '203.0.113.9'
let cookie: string | undefined
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': ip }),
  cookies: async () => ({ set, delete: del, get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`) },
}))

import { isAdmin } from '@/lib/admin/guard'
import { deleteCaseAction, hideCaseAction, loginAction, logoutAction, restoreCaseAction } from './actions'

const sql = getWriteSql()!
const form = (pw: string) => { const f = new FormData(); f.set('password', pw); return f }
const clear = async () => {
  await sql`delete from rate_limit_event where purpose = 'login_fail'`
  await sql`delete from admin_login_failure`
  await sql`delete from admin_session_revoked`
}
const failures = async () => (await sql`select coalesce(sum(count), 0)::int n from admin_login_failure`)[0].n

beforeEach(async () => { set.mockClear(); del.mockClear(); ip = '203.0.113.9'; cookie = undefined; await clear() })
afterAll(async () => { await clear(); await sql.end() })

test('wrong password is reported and sets no cookie', async () => {
  expect(await loginAction({ error: null }, form('nope'))).toEqual({ error: '密碼錯誤' })
  expect(set).not.toHaveBeenCalled()
})

test('right password sets the session cookie and redirects', async () => {
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
  expect(set).toHaveBeenCalledTimes(1)
  expect(set.mock.calls[0][0]).toBe('admin_session')
  expect(await sql`select 1 from rate_limit_event where purpose = 'login_fail'`).toHaveLength(0)
  expect(set.mock.calls[0][2]).toMatchObject({ httpOnly: true, sameSite: 'strict', path: '/admin', maxAge: 43200 })
})

test('after 5 failures even the right password is refused, without a cookie', async () => {
  for (let i = 0; i < 5; i++) expect((await loginAction({ error: null }, form('nope'))).error).toBe('密碼錯誤')
  const res = await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))
  expect(res).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  expect(set).not.toHaveBeenCalled()
})

test('simultaneous wrong attempts: at most 5 get compared, the rest are locked out', async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => loginAction({ error: null }, form('nope'))))
  expect(results.filter((r) => r.error === '密碼錯誤').length).toBeLessThanOrEqual(5)
  expect(results.filter((r) => r.error === '嘗試次數過多，請 15 分鐘後再試').length).toBeGreaterThanOrEqual(5)
  expect(await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  expect(set).not.toHaveBeenCalled()
})

test('attempts made while locked out add no rows', async () => {
  for (let i = 0; i < 5; i++) await loginAction({ error: null }, form('nope'))
  const before = await sql`select 1 from rate_limit_event where purpose = 'login_fail'`
  for (let i = 0; i < 3; i++) {
    expect(await loginAction({ error: null }, form('nope'))).toEqual({ error: '嘗試次數過多，請 15 分鐘後再試' })
  }
  expect(await sql`select 1 from rate_limit_event where purpose = 'login_fail'`).toHaveLength(before.length)
  expect(before).toHaveLength(5)
})

test('addresses inside one IPv6 /64 share one lockout; another /64 can still log in', async () => {
  for (let i = 1; i <= 5; i++) {
    ip = `2001:db8:1:2::${i}`
    expect((await loginAction({ error: null }, form('nope'))).error).toBe('密碼錯誤')
  }
  ip = '2001:db8:1:2:ffff::9'
  expect((await loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).error).toBe('嘗試次數過多，請 15 分鐘後再試')
  ip = '2001:db8:1:3::1'
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
})

test('many failures from many networks never lock out another network', async () => {
  for (let i = 1; i <= 12; i++) {
    ip = `198.51.100.${i}`
    await loginAction({ error: null }, form('nope'))
  }
  ip = '203.0.113.9'
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
})

test('every refused attempt is counted, also while locked out; a successful login is not', async () => {
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
  expect(await failures()).toBe(0)
  for (let i = 0; i < 7; i++) await loginAction({ error: null }, form('nope'))
  expect(await failures()).toBe(7)
  const dump = JSON.stringify(await sql`select * from admin_login_failure`)
  expect(dump).not.toContain('203.0.113.9')
  expect(Object.keys((await sql`select * from admin_login_failure`)[0]).sort()).toEqual(['count', 'minute'])
})

test('logging out ends the session on the server: a copied cookie stops working', async () => {
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
  cookie = set.mock.calls[0][1] as string
  const copied = cookie
  expect(await isAdmin()).toBe(true)
  await expect(logoutAction()).rejects.toThrow('REDIRECT:/admin/login')
  expect(del).toHaveBeenCalledTimes(1)
  cookie = copied
  expect(await isAdmin()).toBe(false)
  // The table holds a hash, not the token itself.
  expect(JSON.stringify(await sql`select * from admin_session_revoked`)).not.toContain(copied.split('.')[1])
  // A new login is a new session.
  await new Promise((r) => setTimeout(r, 2))
  await expect(loginAction({ error: null }, form(process.env.ADMIN_PASSWORD!))).rejects.toThrow('REDIRECT:/admin/cases')
  cookie = set.mock.calls[1][1] as string
  expect(await isAdmin()).toBe(true)
})

test('case actions called without a session redirect to login and change nothing', async () => {
  const state = async () => await sql`select id, status from case_submission where id between 9001 and 9003 order by id`
  const before = await state()
  for (const act of [hideCaseAction, restoreCaseAction, deleteCaseAction]) {
    for (const id of [9001, 9003]) await expect(act(id)).rejects.toThrow('REDIRECT:/admin/login')
  }
  expect(await state()).toEqual(before)
})
