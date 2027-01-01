import { test, expect, type Page } from '@playwright/test'

const NAV = {
  zh: ['探索', '比較', '案例', '個人檔案', '結果', '關於'],
  en: ['Explore', 'Compare', 'Cases', 'Profile', 'Results', 'About'],
} as const

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const locale of ['zh', 'en'] as const) {
  for (const width of [320, 360, 375]) {
    test(`header at ${width}px in ${locale}: all six links on screen, 44px tall, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`/${locale}`)
      const nav = page.locator('header nav')
      expect(await nav.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0)
      // Retried as a whole: the streamed page swaps the language switch for an identical one once.
      await expect(async () => {
        for (const name of NAV[locale]) {
          const link = nav.getByRole('link', { name, exact: true })
          const box = (await link.boundingBox())!
          expect(box.x, name).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width, name).toBeLessThanOrEqual(width)
          expect(box.height, name).toBeGreaterThanOrEqual(44)
        }
        const lang = (await page.locator('header a[hreflang]').boundingBox())!
        expect(lang.x + lang.width).toBeLessThanOrEqual(width)
        expect(lang.height).toBeGreaterThanOrEqual(44)
        // Name and language switch share the first row.
        expect(lang.y).toBeLessThan(44)
        const region = page.locator('header select')
        if (await region.isVisible()) expect((await region.boundingBox())!.height, 'region menu').toBeGreaterThanOrEqual(44)
      }).toPass({ timeout: 10_000 })
      expect(await overflow(page)).toBeLessThanOrEqual(0)
    })
  }
}

test('header marks the current page, and only that one', async ({ page }) => {
  await page.goto('/en/explore?region=us')
  const current = page.locator('header [aria-current]')
  await expect(current).toHaveCount(1)
  await expect(current).toHaveText('Explore')
  await expect(current).toHaveAttribute('aria-current', 'page')
  await expect(current).toHaveCSS('text-decoration-line', 'underline')
  await page.locator('header').getByRole('link', { name: 'About' }).click()
  await expect(current).toHaveText('About')
  await page.goto('/zh/cases/9001')
  await expect(current).toHaveText('案例')
  await expect(current).toHaveAttribute('aria-current', 'true')
  await page.goto('/zh/schools/1')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(current).toHaveCount(0)
})

test('skip link is the first stop and moves focus to the content', async ({ page }) => {
  await page.goto('/zh/about')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: '跳到主要內容' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
})

test('keyboard focus is visible on selects, text boxes and textareas', async ({ page }) => {
  await page.goto('/zh')
  await expect(page.locator('header select').first()).toBeEnabled() // it waits for the scripts
  const outline = () =>
    page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!)
      return { tag: document.activeElement!.tagName, style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
    })
  const seen = new Set<string>()
  for (let i = 0; i < 20 && !(seen.has('SELECT') && seen.has('INPUT')); i++) {
    await page.keyboard.press('Tab')
    const o = await outline()
    if (o.tag === 'BODY') break
    seen.add(o.tag)
    expect(o.style, o.tag).toBe('solid')
    expect(o.width, o.tag).toBeGreaterThanOrEqual(2)
  }
  expect([...seen]).toEqual(expect.arrayContaining(['A', 'SELECT', 'INPUT']))
  await page.goto('/zh/profile')
  const textarea = page.locator('textarea').first()
  if (await textarea.count()) {
    await textarea.focus()
    expect((await outline()).style).toBe('solid')
  }
})

test('language switch keeps the hash', async ({ page }) => {
  await page.goto('/zh/schools/10?x=1#costs')
  await page.locator('header').getByRole('link', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/en\/schools\/10\?x=1#costs$/)
})

test('home head: description, canonical, alternates, preview image, icons, structured data', async ({ page, request }) => {
  await page.goto('/zh')
  const attr = (sel: string, name: string) => page.locator(sel).getAttribute(name)
  await expect(page).toHaveTitle('台灣・美國大學錄取標準查詢 | University Finder')
  expect((await attr('meta[name="description"]', 'content'))!.length).toBeGreaterThan(20)
  expect(await attr('link[rel="canonical"]', 'href')).toMatch(/\/zh$/)
  expect(await attr('link[hreflang="x-default"]', 'href')).toMatch(/\/zh$/)
  expect(await attr('link[hreflang="en"]', 'href')).toMatch(/\/en$/)
  expect(await attr('meta[property="og:site_name"]', 'content')).toBe('University Finder')
  expect(await attr('meta[property="og:locale"]', 'content')).toBe('zh_TW')
  expect(await attr('meta[name="twitter:card"]', 'content')).toBe('summary_large_image')
  expect(await attr('meta[name="theme-color"]', 'content')).toBe('#faf8f2')
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1)
  const og = await request.get(new URL((await attr('meta[property="og:image"]', 'content'))!).pathname)
  expect(og.headers()['content-type']).toBe('image/png')
  const png = await og.body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])

  const apple = await request.get((await attr('link[rel="apple-touch-icon"]', 'href'))!)
  expect(apple.status()).toBe(200)
  const manifest = await (await request.get((await attr('link[rel="manifest"]', 'href'))!)).json()
  expect(manifest).toMatchObject({ name: 'University Finder', background_color: '#faf8f2', theme_color: '#faf8f2' })
  for (const icon of manifest.icons) {
    const body = await (await request.get(icon.src)).body()
    expect(`${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`, icon.src).toBe(icon.sizes)
  }

  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
  expect(ld).toMatchObject({ '@type': 'WebSite', name: 'University Finder', potentialAction: { '@type': 'SearchAction' } })
  expect(ld.potentialAction.target.urlTemplate).toMatch(/\/zh\/explore\?q=\{search_term_string\}$/)
})

test('a page that sets only its own title still gets a full preview, and no wrong canonical', async ({ page }) => {
  await page.goto('/en/cases')
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1)
  await expect(page.locator('meta[name="description"]')).toHaveCount(1)
  const canonical = page.locator('link[rel="canonical"]')
  if (await canonical.count()) expect(await canonical.getAttribute('href')).toMatch(/\/en\/cases$/)
})

test('home and About wrap at 200% text size on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  for (const path of ['/zh', '/en', '/zh/about', '/en/about']) {
    await page.goto(path)
    await page.addStyleTag({ content: 'html{font-size:200%}' })
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('header a, main h1, main h2, main p, main a, main li, main td, main th')]
        .filter((e) => !e.closest('[class*="sr-only"], [data-skip-link]') && e.getBoundingClientRect().right > innerWidth + 1)
        .map((e) => e.textContent!.slice(0, 40)),
    )
    expect(clipped, path).toEqual([])
  }
})

test.describe('404 page', () => {
  test('uses the language of the path and searches Explore', async ({ page }) => {
    const res = await page.goto('/en/no-such-page')
    expect(res?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
    await expect(page).toHaveTitle('Page not found | University Finder')
    const main = page.locator('main')
    await expect(main).not.toContainText('找不到')
    await expect(main.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/en')
    await expect(main.locator('a[href="/en/explore"]')).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
    await main.getByRole('searchbox').fill('Stanford')
    await main.getByRole('searchbox').press('Enter')
    await expect(page).toHaveURL(/\/en\/explore\?q=Stanford/)
    await expect(page.locator('main')).toContainText('Stanford University')
  })

  test('a missing school in Chinese gets the same page in Chinese', async ({ page }) => {
    const res = await page.goto('/zh/schools/99999999')
    expect(res?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('找不到頁面')
    await expect(page).toHaveTitle('找不到頁面 | University Finder')
    await expect(page.locator('main')).not.toContainText('Page not found')
  })
})

test('footer links to About, privacy and the report form with the current path', async ({ page }) => {
  await page.goto('/zh/schools/1')
  const footer = page.locator('footer')
  await expect(footer).toContainText('由 Terry Wang 製作')
  await expect(footer.getByRole('link', { name: '關於' })).toHaveAttribute('href', '/zh/about')
  await expect(footer.getByRole('link', { name: '回報錯誤' })).toHaveAttribute('href', '/zh/report?path=%2Fzh%2Fschools%2F1')
  await footer.getByRole('link', { name: '隱私' }).click()
  await expect(page).toHaveURL(/\/zh\/about#privacy$/)
  await expect(page.locator('#privacy')).toBeInViewport()
})

test('the report link never carries a case manage token', async ({ page }) => {
  await page.goto('/zh/cases/manage/not-a-real-token')
  const report = page.locator('footer').getByRole('link', { name: '回報錯誤' })
  await expect(report).toBeVisible()
  await expect(page.locator('header [aria-current]')).toHaveText('案例')
  await expect(report).toHaveAttribute('href', '/zh/report')
})

test('about: coverage from the data, what is missing, machine-read figures, reporting', async ({ page }) => {
  await page.goto('/zh/about')
  const main = page.locator('main')
  await expect(page.getByRole('heading', { name: '收錄範圍' })).toBeVisible()
  await expect(page.getByRole('row', { name: /第一階段篩選結果/ })).toContainText('2024–2026')
  await expect(page.getByRole('row', { name: /美國學費/ })).toContainText('2022–2024')
  for (const t of ['四技申請', '繁星推薦', '第二階段的分數', '美國社區大學', '用圖片公告', '不是官方網站', '無法回覆', '2026 年入學＝115 學年度'])
    await expect(main).toContainText(t)
  await expect(main.locator('a[href="/zh/report"]')).toBeVisible()
  await expect(main).toContainText('最近抓取：2026-10-30')
  await page.goto('/en/about')
  await expect(main).toContainText('College Admissions Committee (CAC, 大學甄選入學委員會)')
  await expect(main).toContainText('University Admission Committee (UAC, 大學考試入學分發委員會)')
  await expect(main).toContainText('CEEC briefing on GSAT statistics')
  await expect(main).toContainText('not affiliated with CAC, UAC, JCTV, the Ministry of Education or the U.S. Department of Education')
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('a note says which pages need it', async ({ page }) => {
    await page.goto('/zh/explore')
    await expect(page.locator('noscript p')).toBeVisible()
    // Playwright's text selectors skip <noscript>, so read the element itself.
    // Every page that stays empty without it is named; measured with JavaScript off on each kind of page.
    expect(await page.locator('noscript p').textContent()).toBe(
      '探索、比較、案例、個人檔案、結果和回報錯誤這幾頁需要開啟 JavaScript 才能使用；首頁、關於本站、學校與校系頁面不需要。',
    )
    await page.goto('/en/schools/1')
    await expect(page.locator('noscript p')).toBeVisible()
    expect(await page.locator('noscript p').textContent()).toBe(
      'The Explore, Compare, Cases, Profile, Results and “Report a problem” pages need JavaScript. The home page, About, and school and program pages work without it.',
    )
  })
})
