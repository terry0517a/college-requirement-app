import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'

// Day-wide takedown of cases, and error reports from the public form to the admin list.
// Fixtures are written only to a *_test database.
async function withSql<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('these tests need a *_test database')
  const sql = postgres(url, { max: 1 })
  try {
    return await fn(sql)
  } finally {
    await sql.end()
  }
}

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('管理密碼').fill(process.env.ADMIN_PASSWORD ?? 'test-admin-password')
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/cases/)
}

test.beforeAll(() => withSql((sql) => sql`delete from rate_limit_event where purpose in ('report_net_attempt', 'report_net', 'report_all')`))

test('day-wide takedown hides every case of that day at once, and only that day', async ({ page }) => {
  // A day no other test uses.
  const tag = `整天下架測試 ${Date.now()}`
  const add = (status: string, at: string, k: string) =>
    withSql(async (sql) => {
      const u = tag + k
      const [r] = await sql<{ id: number }[]>`
        insert into case_submission (institution_id, apply_year, channel, result, story, status, manage_token_hash, content_hash, created_at)
        values (6, 115, 'tw_apply', 'admitted', ${u}, ${status}, md5(${u}) || md5(${u + 'a'}), md5(${u + 'b'}) || md5(${u + 'c'}), ${at})
        returning id`
      return r.id
    })
  try {
    const pending = await add('pending', '2026-03-10T02:00:00Z', 'p')
    const shown = await add('published', '2026-03-10T03:00:00Z', 'q')
    const nextDay = await add('published', '2026-03-11T03:00:00Z', 'r')
    const status = async (id: number) => (await page.request.get(`/zh/cases/${id}`)).status()

    await login(page)
    await page.getByLabel('投稿日期').fill('2026-03-10')
    await page.getByRole('button', { name: '篩選' }).click()
    await expect(page).toHaveURL(/day=2026-03-10/)
    await expect(page.getByRole('article', { name: `案例 ${pending}`, exact: true })).toBeVisible()
    expect([await status(shown), await status(nextDay)]).toEqual([200, 200])

    const bar = page.getByRole('region', { name: '整天下架' })
    await expect(bar).toContainText('共 2 則（待審核 1、已公開 1）')
    await bar.getByText('這天全部下架').click()
    await bar.getByRole('button', { name: '確定下架 2 則' }).click()
    await expect(bar).toContainText('共 0 則')
    expect([await status(shown), await status(nextDay)]).toEqual([404, 200])
    const rows = await withSql((sql) => sql`select id, status from case_submission where id in ${sql([pending, shown, nextDay])} order by id`)
    expect(rows.map((r) => r.status)).toEqual(['hidden', 'hidden', 'published'])
  } finally {
    await withSql((sql) => sql`delete from case_submission where story like ${tag + '%'}`)
  }
})

test('error report: sent from the form, seen in admin with a link to the page, marked done, deleted', async ({ page }) => {
  const message = `端對端回報 ${Date.now()}`
  try {
    await page.goto('/zh/report?path=/zh/programs/101')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
    await expect(page.locator('form')).toContainText('/zh/programs/101')
    await page.getByLabel('問題類型').selectOption({ label: '數字有誤' })
    await page.getByLabel('說明').fill(`${message} 請打 0912345678`)
    await page.waitForTimeout(5200)
    await page.getByRole('button', { name: '送出' }).click()
    await expect(page.locator('form').getByRole('alert')).toContainText('電話')
    await page.getByLabel('說明').fill(message)
    await page.getByRole('button', { name: '送出' }).click()
    await expect(page.getByText('收到了，謝謝你告訴我們！')).toBeVisible()

    await login(page)
    await page.goto('/admin')
    await expect(page.getByRole('link', { name: /待審核的案例/ })).toHaveAttribute('href', '/admin/cases')
    const waiting = page.getByRole('link', { name: /未處理的回報/ })
    expect(Number((await waiting.innerText()).replace(/\D/g, ''))).toBeGreaterThanOrEqual(1)
    await page.getByRole('navigation').getByRole('link', { name: '錯誤回報' }).click()
    await expect(page).toHaveURL(/\/admin\/reports$/)
    const item = page.getByRole('article').filter({ hasText: message })
    await expect(item).toContainText('數字有誤')
    await expect(item.getByRole('link', { name: '/zh/programs/101' })).toHaveAttribute('href', '/zh/programs/101')
    await item.getByRole('button', { name: '標為已處理' }).click()
    await expect(item.getByText('已處理', { exact: true })).toBeVisible()
    expect(await withSql((sql) => sql`select status from error_report where message = ${message}`)).toMatchObject([{ status: 'done' }])
    await item.getByText('刪除', { exact: true }).click()
    await item.getByRole('button', { name: '確定刪除' }).click()
    await expect(item).toHaveCount(0)
  } finally {
    await withSql((sql) => sql`delete from error_report where message = ${message}`)
  }
})

test('the report form shows only a same-site path, never a private manage token', async ({ page }) => {
  const token = 'c'.repeat(64)
  await page.goto(`/en/report?path=${encodeURIComponent(`/en/cases/manage/${token}`)}`)
  await expect(page.locator('form')).toContainText('/en/cases/manage')
  await expect(page.locator('form')).not.toContainText(token)
  for (const bad of ['https://evil.example/x', '//evil.example/x', '/\\evil.example/x']) {
    await page.goto(`/en/report?path=${encodeURIComponent(bad)}`)
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible()
    await expect(page.locator('form')).not.toContainText('evil.example')
  }
})
