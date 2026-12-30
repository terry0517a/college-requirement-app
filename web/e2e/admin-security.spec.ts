import { test, expect, type Page } from '@playwright/test'

const PASSWORD = process.env.ADMIN_PASSWORD ?? 'test-admin-password'

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('管理密碼').fill(PASSWORD)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).toHaveURL(/\/admin\/cases/)
}

// Collects blocked scripts and page errors from the moment a page starts loading.
async function watch(page: Page): Promise<string[]> {
  const problems: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) problems.push(m.text())
  })
  page.on('pageerror', (e) => problems.push(String(e)))
  return problems
}

test('admin pages allow only scripts with this request\'s nonce, and still work', async ({ page }) => {
  const problems = await watch(page)
  await login(page)
  const nonces = new Set<string>()
  for (const url of ['/admin/usage', '/admin/usage/summary', '/admin/cases']) {
    const res = await page.goto(url)
    const csp = res!.headers()['content-security-policy']
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1]
    expect(nonce, `${url}: ${csp}`).toBeTruthy()
    expect(csp).toContain("frame-ancestors 'none'")
    nonces.add(nonce!)
    const tags = (await res!.text()).match(/<script\b[^>]*>/g) ?? []
    expect(tags.length).toBeGreaterThan(0)
    for (const t of tags) expect(t, url).toContain(`nonce="${nonce}"`)
  }
  expect(nonces.size).toBe(3)
  // Client-side navigation and a server action.
  await page.getByRole('link', { name: '使用統計' }).click()
  await expect(page.getByRole('heading', { name: '使用統計' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: '登出' }).click()
  await expect(page).toHaveURL(/\/admin\/login/)
  expect(problems).toEqual([])
})

test('an injected inline script does not run on /admin', async ({ page }) => {
  await page.goto('/admin/login')
  await expect(page.getByLabel('管理密碼')).toBeVisible()
  const ran = await page.evaluate(() => {
    const d = document.createElement('div')
    d.innerHTML = '<img src="data:," onerror="window.__xss = 1">'
    document.body.append(d)
    return new Promise((r) => setTimeout(() => r((window as unknown as { __xss?: number }).__xss ?? 0), 300))
  })
  expect(ran).toBe(0)
})

test('public pages keep the site-wide policy, without script rules', async ({ request }) => {
  const csp = (await request.get('/zh')).headers()['content-security-policy']
  expect(csp).toBe("frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'")
})

test('logging out ends the session on the server: a copied cookie is refused', async ({ page, context }) => {
  await login(page)
  const copied = (await context.cookies()).filter((c) => c.name === 'admin_session')
  expect(copied).toHaveLength(1)
  await page.getByRole('button', { name: '登出' }).click()
  await expect(page).toHaveURL(/\/admin\/login/)
  await context.addCookies(copied)
  expect((await page.request.get('/admin/usage/export')).status()).toBe(401)
  await page.goto('/admin/usage')
  await expect(page).toHaveURL(/\/admin\/login/)
})
