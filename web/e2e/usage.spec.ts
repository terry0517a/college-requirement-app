import { test, expect } from '@playwright/test'
import postgres from 'postgres'

const PASSWORD = process.env.ADMIN_PASSWORD ?? 'test-admin-password'

// Playwright does not expose the body of a sendBeacon Blob request, so the
// page's sendBeacon is wrapped to record what it is asked to send.
test('navigating sends one beacon per page', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __beacons: string[] }
    w.__beacons = []
    const orig = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      if (String(url).endsWith('/api/visit') && data instanceof Blob) {
        void data.text().then((t) => w.__beacons.push(JSON.parse(t).path))
      }
      return orig(url, data)
    }
  })
  await page.goto('/zh')
  await page.getByRole('link', { name: '探索' }).first().click()
  await expect(page).toHaveURL(/\/zh\/explore/)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons))
    .toEqual(['/zh', '/zh/explore'])
})

test('refused visits and failed logins show on the usage page and in the export', async ({ page }) => {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  test.skip(!url, 'no write database configured')
  if (!new URL(url!).pathname.slice(1).endsWith('_test')) throw new Error('refusing to write: not a *_test database')
  const sql = postgres(url!, { max: 1 })
  try {
    // Yesterday, so visits made by other specs today cannot change the numbers.
    const [{ day }] = await sql<{ day: string }[]>`
      select ((now() at time zone 'Asia/Taipei')::date - 1)::text as day`
    await sql`delete from visit_refused_daily where day = ${day}`
    await sql`insert into visit_refused_daily (day, reason, count) values
      (${day}, 'new_visitor_cap', 12), (${day}, 'view_cap', 1345), (${day}, 'network_view_cap', 6)`
    await sql`insert into admin_login_failure as f (minute, count) values (date_trunc('minute', now()) - interval '2 hours', 7)
      on conflict (minute) do update set count = f.count + 7`
    try {
      await page.goto('/admin/login')
      await page.getByLabel('管理密碼').fill(PASSWORD)
      await page.getByRole('button', { name: '登入' }).click()
      await expect(page).toHaveURL(/\/admin\/cases/)
      await page.goto('/admin/usage')
      await expect(page.getByRole('heading', { name: '近 30 天未計入的造訪' })).toBeVisible()
      await expect(page.getByRole('row', { name: `${day} 12 1,345 6 1,363` })).toBeVisible()
      const failures = await page.getByText(/近 24 小時登入失敗/).innerText()
      expect(Number(/登入失敗\s*([\d,]+)/.exec(failures)![1].replace(/,/g, ''))).toBeGreaterThanOrEqual(7)
      await expect(page.getByText('建議引用「每日不重複訪客」', { exact: false })).toBeVisible()
      const csv = await (await page.request.get('/admin/usage/export')).text()
      expect(csv).toContain(`${day},12,1345,6,1363`)
      expect(csv).toContain('cannot fully prevent inflation or undercounting')
      await page.goto('/admin/usage/summary')
      await expect(page.getByText('無法完全防止灌水或漏算', { exact: false })).toBeVisible()
    } finally {
      await sql`delete from visit_refused_daily where day = ${day}`
    }
  } finally {
    await sql.end()
  }
})

test('the scheduled rollup route answers 204 however often it is called', async ({ request }) => {
  for (let i = 0; i < 3; i++) {
    const res = await request.get('/api/usage-rollup')
    expect(res.status()).toBe(204)
    expect(res.headers()['cache-control']).toContain('no-store')
  }
})
