import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'

// Submissions are limited per source (5 per Taipei day, 30 attempts per hour), per network
// (8 a day, 120 attempts an hour) and site-wide (300 a day), and every e2e run comes from
// the same source. Before the tests, clear the submit counters so
// repeated local runs on one day cannot hit the limit, and remove e2e cases left behind
// by an aborted run (older than an hour, so a parallel worker's case is never touched).
// Only on a *_test database.
const STORY_PREFIX = '端對端測試心得'

function writeUrl(): string | null {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) return null
  const dbName = new URL(url).pathname.slice(1)
  if (!dbName.endsWith('_test')) {
    throw new Error(`refusing to clean up cases: database "${dbName}" does not end with _test`)
  }
  return url
}

async function withSql(fn: (sql: postgres.Sql) => Promise<unknown>) {
  const url = writeUrl()
  if (!url) return
  const sql = postgres(url, { max: 1 })
  try {
    await fn(sql)
  } finally {
    await sql.end()
  }
}

test.beforeAll(async () => {
  await withSql(async (sql) => {
    await sql`delete from rate_limit_event where purpose in ('submit', 'submit_attempt', 'submit_net', 'submit_net_attempt', 'submit_all')`
    await sql`delete from case_submission
      where id >= 9100 and story like ${STORY_PREFIX + '%'} and created_at < now() - interval '1 hour'`
  })
})

// Removes the case behind a manage link, whatever state it is in.
const dropByManageLink = (manage: string) =>
  withSql((sql) => sql`delete from case_submission where manage_token_hash = encode(sha256(${manage.split('/').pop()!}::bytea), 'hex')`)

async function loginAdmin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('管理密碼').fill(process.env.ADMIN_PASSWORD ?? 'test-admin-password')
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/cases/)
}

async function fillNtuCase(page: Page, story: string) {
  await page.goto('/zh/cases/new')
  await page.getByLabel('學校').fill('臺灣大學')
  await page.getByRole('option', { name: /國立臺灣大學/ }).click()
  await page.getByLabel('校系').selectOption({ label: '資訊工程學系' })
  await page.getByLabel('申請年份').selectOption('115')
  await page.getByLabel('申請管道').selectOption('tw_apply')
  await page.getByLabel('結果').selectOption('admitted')
  await page.getByLabel('心得').fill(story)
  // The server refuses forms sent less than 5 seconds after they were loaded.
  await page.waitForTimeout(5200)
  await page.getByRole('button', { name: '送出' }).click()
}

test('submit a case without logging in → success screen with a manage link → delete it with the link', async ({ page }) => {
  let link: string | null = null
  try {
    const story = `${STORY_PREFIX} ${Date.now()}`
    await fillNtuCase(page, story)
    const manageLink = page.getByTestId('manage-link')
    await expect(manageLink).toBeVisible()
    const manage = await manageLink.inputValue()
    link = manage
    expect(manage).toMatch(/\/zh\/cases\/manage\/[0-9a-f]{64}$/)
    await expect(page.getByText('這條連結只會顯示這一次')).toBeVisible()
    // It has text, so a person reads it first: the visitor is told, and there is no public page to open.
    await expect(page.getByText('這則案例會先由人看過才公開')).toBeVisible()
    await expect(page.getByRole('link', { name: '查看案例' })).toHaveCount(0)
    // The token never appears in the page URL.
    expect(page.url()).not.toContain('/manage/')
    const token = manage.split('/').pop()!

    // One-time means one-time: navigate away in the app, come back, and the link is gone.
    await page.locator('header').getByRole('link', { name: '探索' }).click()
    await expect(page).toHaveURL(/\/zh\/explore/)
    await page.goBack()
    await expect(page).toHaveURL(/\/zh\/cases\/new$/)
    await expect(page.getByRole('button', { name: '送出' })).toBeVisible()
    await expect(page.getByTestId('manage-link')).toHaveCount(0)
    expect(await page.content()).not.toContain(token)

    // Nothing issued from the manage page carries the token, except the page load itself
    // and the delete server action posted to it.
    const leaks: string[] = []
    page.on('request', (req) => {
      const isPageLoad = req.isNavigationRequest() && req.url() === manage
      const isAction = req.method() === 'POST' && req.headers()['next-action'] !== undefined && req.url() === manage
      if (isPageLoad || isAction) return
      if (req.url().includes(token) || (req.postDataBuffer()?.toString('utf8') ?? '').includes(token)) leaks.push(`${req.method()} ${req.url()}`)
    })
    // Playwright cannot read sendBeacon Blob bodies: record them in the page (as usage.spec does).
    await page.addInitScript(() => {
      const w = window as unknown as { __beacons: string[] }
      w.__beacons = []
      const orig = navigator.sendBeacon.bind(navigator)
      navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        if (data instanceof Blob) void data.text().then((t) => w.__beacons.push(`${String(url)} ${t}`))
        else w.__beacons.push(`${String(url)} ${String(data ?? '')}`)
        return orig(url, data)
      }
    })
    const res = await page.goto(manage)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons))
      .toEqual([`/api/visit ${JSON.stringify({ path: '/zh/cases/manage' })}`])
    expect(res?.status()).toBe(200)
    expect(res?.headers()['referrer-policy']).toBe('no-referrer')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    // The address holds the secret that can delete the case: the head must not repeat it.
    await expect(page).toHaveTitle('管理我的案例 | University Finder')
    await expect(page.locator('link[rel="canonical"], link[rel="alternate"][hreflang], meta[property="og:url"]')).toHaveCount(0)
    expect(await page.locator('head').innerHTML()).not.toContain(new URL(page.url()).pathname.split('/').pop()!)
    await expect(page.locator('main')).toContainText('國立臺灣大學')
    await expect(page.locator('main')).toContainText('資訊工程學系')
    await expect(page.locator('main')).toContainText('待審核')
    await page.getByRole('button', { name: '刪除這則案例' }).click()
    await page.getByRole('button', { name: '確定刪除' }).click()
    await expect(page).toHaveURL(/\/zh\/cases\?deleted=1$/)
    await expect(page.getByText('案例已刪除')).toBeVisible()

    expect(leaks).toEqual([])

    // The link no longer works.
    expect((await page.goto(manage))?.status()).toBe(404)
  } finally {
    if (link !== null) await dropByManageLink(link)
  }
})

test('deleting with a link that was just used lands on not found, without errors', async ({ page, context }) => {
  let link: string | null = null
  const errors: string[] = []
  try {
    await fillNtuCase(page, `${STORY_PREFIX} twice ${Date.now()}`)
    const manage = await page.getByTestId('manage-link').inputValue()
    link = manage

    // Two tabs on the same link: the first deletes, then the second tries.
    const first = await context.newPage()
    await first.goto(manage)
    await page.goto(manage)
    page.on('pageerror', (e) => errors.push(e.message))
    await first.getByRole('button', { name: '刪除這則案例' }).click()
    await first.getByRole('button', { name: '確定刪除' }).click()
    await expect(first).toHaveURL(/\/zh\/cases\?deleted=1/)

    const redirects: string[] = []
    page.on('response', (r) => {
      const loc = r.headers()['location'] ?? r.headers()['x-action-redirect']
      if (loc) redirects.push(loc)
    })
    await page.getByRole('button', { name: '刪除這則案例' }).click()
    await page.getByRole('button', { name: '確定刪除' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('找不到頁面')
    expect(page.url()).toBe(manage)
    expect(redirects).toEqual([])
    expect(errors).toEqual([])
  } finally {
    if (link !== null) await dropByManageLink(link)
  }
})

test('text case: not public until an admin approves it, then public at once', async ({ page, browser }) => {
  // A form, an admin login, two decisions and nine requests to check them: about 9 s alone,
  // more than the 30 s limit when every other spec runs beside it on a busy machine.
  test.slow()
  let link: string | null = null
  const admin = await (await browser.newContext()).newPage()
  try {
    const story = `${STORY_PREFIX} 審核 ${Date.now()}`
    await fillNtuCase(page, story)
    link = await page.getByTestId('manage-link').inputValue()

    await loginAdmin(admin)
    const item = admin.getByRole('article').filter({ hasText: story })
    await expect(item.getByText(story)).toBeVisible()
    const id = /\d+/.exec((await item.getAttribute('aria-label'))!)![0]
    const isPublic = async () => ({
      page: (await page.request.get(`/zh/cases/${id}`)).status(),
      list: (await (await page.request.get('/zh/cases')).text()).includes(`/zh/cases/${id}"`),
      sitemap: (await (await page.request.get('/sitemap.xml')).text()).includes(`/zh/cases/${id}<`),
    })
    expect(await isPublic()).toEqual({ page: 404, list: false, sitemap: false })

    await item.getByRole('button', { name: '通過' }).click()
    await expect(item).toHaveCount(0)
    expect(await isPublic()).toEqual({ page: 200, list: true, sitemap: true })
    await page.goto(link)
    await expect(page.locator('main')).toContainText('已公開')

    await admin.goto('/admin/cases?status=published')
    await admin.getByRole('article', { name: `案例 ${id}`, exact: true }).getByRole('button', { name: '下架' }).click()
    await expect(admin.getByRole('article', { name: `案例 ${id}`, exact: true })).toHaveCount(0)
    expect(await isPublic()).toEqual({ page: 404, list: false, sitemap: false })
    await page.reload()
    await expect(page.locator('main')).toContainText('已下架')
  } finally {
    await admin.context().close()
    if (link !== null) await dropByManageLink(link)
  }
})

test('numbers-only case is public at once', async ({ page }) => {
  let link: string | null = null
  // The same numbers left behind by an aborted run would count as a duplicate.
  await withSql((sql) => sql`delete from case_submission where institution_id = 5 and story is null and scores = '{"gsat": {"國文": 7, "英文": 6}}'::jsonb`)
  try {
    await page.goto('/zh/cases/new?school=5')
    await page.getByLabel('校系').selectOption({ label: '測試學系' })
    await page.getByLabel('申請年份').selectOption('115')
    await page.getByLabel('申請管道').selectOption('tw_apply')
    await page.getByLabel('結果').selectOption('rejected')
    await page.getByLabel('國文').fill('7')
    await page.getByLabel('英文').fill('6')
    await expect(page.getByText('有寫文字的案例會先由人看過才公開')).toBeVisible()
    await page.waitForTimeout(5200)
    await page.getByRole('button', { name: '送出' }).click()
    link = await page.getByTestId('manage-link').inputValue()
    await expect(page.getByText('這則案例已經公開')).toBeVisible()
    const view = page.getByRole('link', { name: '查看案例' })
    const href = (await view.getAttribute('href'))!
    expect(href).toMatch(/^\/zh\/cases\/\d+$/)
    await view.click()
    await expect(page).toHaveURL(new RegExp(`${href}$`))
    await expect(page.getByRole('table')).toContainText('國文')
    // Back shows an empty form, not the one-time link.
    await page.goBack()
    await expect(page.getByRole('button', { name: '送出' })).toBeVisible()
    await expect(page.getByTestId('manage-link')).toHaveCount(0)
  } finally {
    if (link !== null) await dropByManageLink(link)
  }
})

test('the case form is not indexed', async ({ page }) => {
  for (const locale of ['zh', 'en']) {
    await page.goto(`/${locale}/cases/new`)
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  }
})

test('a letters-only social handle is refused', async ({ page }) => {
  await fillNtuCase(page, `${STORY_PREFIX} 我的 line 是 xiaoming`)
  await expect(page.locator('form').getByRole('alert')).toContainText('社群帳號')
})

test('a phone number is refused with a reason and the text stays in the form', async ({ page }) => {
  const story = `${STORY_PREFIX} 有問題請打 0912345678`
  await fillNtuCase(page, story)
  // Next.js has its own (empty) role=alert route announcer outside the form.
  await expect(page.locator('form').getByRole('alert')).toContainText('電話')
  await expect(page.getByLabel('心得')).toHaveValue(story)
  await expect(page.getByLabel('校系')).toHaveValue('101')
  await expect(page.getByTestId('manage-link')).toHaveCount(0)
})

test('unknown manage token shows not found', async ({ page }) => {
  const r = await page.goto('/zh/cases/manage/' + 'a'.repeat(64))
  expect(r!.status()).toBe(404)
  const bad = await page.goto('/zh/cases/manage/not-a-token')
  expect(bad!.status()).toBe(404)
})

test('robots.txt keeps manage links out of search engines', async ({ request }) => {
  const txt = await (await request.get('/robots.txt')).text()
  expect(txt).toContain('Disallow: /zh/cases/manage/')
  expect(txt).toContain('Disallow: /en/cases/manage/')
})

test.describe('public case list and detail', () => {
  test('list shows the published seed cases and not the hidden one', async ({ page }) => {
    await page.goto('/zh/cases')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('申請案例')
    await expect(page.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9002"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toHaveAttribute('href', '/zh/cases/new')
  })

  test('filters: result=rejected leaves only 9002; bad parameters are ignored', async ({ page }) => {
    await page.goto('/zh/cases?result=rejected')
    await expect(page.locator('a[href="/zh/cases/9002"]')).toBeVisible()
    await expect(page.locator('a[href="/zh/cases/9001"]')).toHaveCount(0)
    const res = await page.goto('/zh/cases?page=99999999999&school=abc&year=-1&result=nope')
    expect(res?.status()).toBe(200)
    await expect(page.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    // A page past the end shows the last page, not "no cases" under a count that says there are some.
    const huge = await page.goto('/zh/cases?page=9999999')
    expect(huge?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('申請案例')
    await expect(page.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(page.getByText('還沒有符合的案例')).toHaveCount(0)
  })

  test('?deleted=1 shows the deleted notice; the share button carries the school filter', async ({ page }) => {
    await page.goto('/zh/cases?deleted=1&school=1')
    await expect(page.getByText('案例已刪除')).toBeVisible()
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toHaveAttribute('href', '/zh/cases/new?school=1')
  })

  test('empty filter shows the empty state with a share button', async ({ page }) => {
    await page.goto('/zh/cases?year=1')
    await expect(page.getByText('還沒有符合的案例')).toBeVisible()
    await expect(page.getByRole('link', { name: '分享我的案例' }).first()).toBeVisible()
  })

  test('detail page shows the fixed notice, the primary-route label and the date', async ({ page }) => {
    const res = await page.goto('/zh/cases/9001')
    expect(res?.status()).toBe(200)
    await expect(page.getByText('使用者投稿，內容為投稿人自述，本站未查證')).toBeVisible()
    await expect(page.locator('dl')).toContainText('正取')
    await expect(page.getByText('投稿日期 2026-11-01')).toBeVisible()
    await expect(page.getByRole('table')).toContainText('國文')
    await expect(page.getByRole('link', { name: '看這所學校' })).toHaveAttribute('href', '/zh/schools/1')
    await expect(page.getByRole('link', { name: '看這個校系' })).toHaveAttribute('href', '/zh/programs/101')
  })

  test('story HTML is shown as text, never as markup', async ({ page }) => {
    await page.goto('/zh/cases/9001')
    await expect(page.getByText('<b>x</b>')).toBeVisible()
    await expect(page.locator('article b')).toHaveCount(0)
  })

  test('English detail page shows the English notice', async ({ page }) => {
    await page.goto('/en/cases/9002')
    await expect(page.getByText('Submitted by a user. Self-reported and not verified by this site.')).toBeVisible()
    await expect(page.locator('dl')).toContainText('Rejected')
  })

  test('hidden and malformed case ids are real 404s', async ({ request }) => {
    for (const path of ['/zh/cases/9003', '/zh/cases/abc', '/en/cases/9003', '/zh/cases/99999']) {
      expect((await request.get(path)).status(), path).toBe(404)
    }
  })

  test('sitemap lists the list page and published cases only', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    expect(xml).toContain('/zh/cases</loc>')
    expect(xml).toContain('/zh/cases/9001<')
    expect(xml).not.toContain('/cases/9003')
    expect(xml).not.toContain('/cases/new')
    expect(xml).not.toContain('/cases/manage')
  })
})

test.describe('cases on school, program and compare pages', () => {
  test('school page: toc entry, seed case 9001 shown, hidden 9003 not, no Reddit link on a TW school', async ({ page }) => {
    await page.goto('/zh/schools/1')
    await expect(page.getByRole('navigation').getByRole('link', { name: '案例' }).first()).toBeVisible()
    const section = page.locator('section#cases')
    await expect(section.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(section.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(section.getByRole('link', { name: '看全部' })).toHaveAttribute('href', '/zh/cases?school=1')
    await expect(page.locator('a[href*="reddit.com"]')).toHaveCount(0)
  })

  test('school page without cases invites the first one', async ({ page }) => {
    await page.goto('/zh/schools/2')
    const link = page.locator('section#cases').getByRole('link', { name: '還沒有案例，分享你的' })
    await expect(link).toBeVisible()
    expect(await link.getAttribute('href')).toContain('school=2')
  })

  test('program page lists only that program\'s cases', async ({ page }) => {
    await page.goto('/zh/programs/101')
    const section = page.locator('section#cases')
    await expect(section.locator('a[href="/zh/cases/9001"]')).toBeVisible()
    await expect(section.locator('a[href="/zh/cases/9003"]')).toHaveCount(0)
    await expect(section.getByRole('link', { name: '看全部' })).toHaveAttribute('href', '/zh/cases?school=1&program=101')
  })

  test('US school page has a safe external Reddit search link with a note', async ({ page }) => {
    await page.goto('/zh/schools/10')
    const link = page.locator('a[href*="reddit.com"]')
    await expect(link).toHaveCount(1)
    const href = (await link.getAttribute('href')) ?? ''
    expect(href).toContain('https://www.reddit.com/r/collegeresults/search/?q=')
    expect(href).toContain('Stanford%20University')
    expect(href).toContain('restrict_sr=1')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    await expect(page.locator('section#cases').getByText('外部網站，非本站內容')).toBeVisible()
  })

  test('compare page has a case-count row linking to each program\'s cases', async ({ page }) => {
    await page.goto('/zh/compare?ids=101,1002')
    const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '案例數' }) })
    await expect(row).toBeVisible()
    await expect(row.locator('a[href="/zh/cases?school=1&program=101"]')).toBeVisible()
    await expect(row.locator('a[href="/zh/cases?school=10"]')).toBeVisible()
    await page.goto('/zh/compare?ids=101,102')
    const zero = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '案例數' }) })
    await expect(zero.locator('a[href="/zh/cases?school=1&program=102"]')).toHaveText('0')
  })
})

// What was typed before the page's scripts ran used to be lost without a word.
test('the case and report forms take answers only once they can keep them', async ({ page }) => {
  for (const [path, field] of [['/zh/cases/new', '學校'], ['/zh/report', '說明']] as const) {
    let release = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await held
      await route.continue()
    })
    await page.goto(path, { waitUntil: 'commit' })
    const box = page.getByLabel(field).first()
    await expect(box).toBeVisible()
    await expect(box).toBeDisabled()
    release()
    await box.fill('臺灣')
    await expect(box).toHaveValue('臺灣')
    await page.unroute(/\/_next\/static\/.*\.js/)
  }
})
