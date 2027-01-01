import { test, expect, type Page } from '@playwright/test'

const SITE = { zh: 'University Finder', en: 'University Finder' } as const

// path asked for, address the page claims (without the origin), title without the site name
const PAGES: { path: string; canonical: string; title: string; index: boolean }[] = [
  { path: '/zh/explore', canonical: '/zh/explore', title: '探索學校', index: true },
  { path: '/en/explore?q=stanford&region=us&page=2', canonical: '/en/explore', title: 'Explore schools', index: true },
  { path: '/zh/schools/1', canonical: '/zh/schools/1', title: '國立臺灣大學', index: true },
  { path: '/en/schools/10', canonical: '/en/schools/10', title: 'Stanford University', index: true },
  { path: '/zh/programs/101', canonical: '/zh/programs/101', title: '國立臺灣大學 資訊工程學系', index: true },
  { path: '/en/programs/1002', canonical: '/en/programs/1002', title: 'Computer and Information Sciences – Stanford University', index: true },
  { path: '/zh/cases', canonical: '/zh/cases', title: '申請案例', index: true },
  { path: '/zh/cases?result=rejected&page=3', canonical: '/zh/cases', title: '申請案例', index: true },
  { path: '/zh/cases/9001', canonical: '/zh/cases/9001', title: '國立臺灣大學 資訊工程學系 115 申請案例', index: true },
  { path: '/zh/cases/new', canonical: '/zh/cases/new', title: '分享我的申請案例', index: false },
  { path: '/zh/compare?ids=101,1002', canonical: '/zh/compare', title: '比較校系', index: false },
  { path: '/zh/profile', canonical: '/zh/profile', title: '個人檔案', index: false },
  { path: '/en/results', canonical: '/en/results', title: 'Your fit results', index: false },
  { path: '/zh/report?path=%2Fzh%2Fschools%2F1', canonical: '/zh/report', title: '回報錯誤', index: false },
]

const attr = (page: Page, sel: string, name: string) => page.locator(sel).getAttribute(name)

for (const p of PAGES) {
  test(`${p.path}: title, description, one address, both languages, preview`, async ({ page }) => {
    await page.goto(p.path)
    const locale = p.path.startsWith('/en') ? 'en' : 'zh'
    const other = p.canonical.replace(/^\/(zh|en)/, '')
    await expect(page).toHaveTitle(`${p.title} | ${SITE[locale]}`)

    const description = (await attr(page, 'meta[name="description"]', 'content'))!
    expect(description.length).toBeGreaterThan(15)
    // A description of this page, not the one every page would otherwise share.
    if (!/\/(zh|en)$/.test(p.canonical)) {
      const home = await page.request.get(`/${locale}`)
      expect(await home.text()).not.toContain(`<meta name="description" content="${description}"`)
    }

    const canonical = (await attr(page, 'link[rel="canonical"]', 'href'))!
    expect(new URL(canonical).pathname).toBe(p.canonical)
    expect(new URL(canonical).search).toBe('')
    expect(new URL((await attr(page, 'link[hreflang="zh-Hant-TW"]', 'href'))!).pathname).toBe(`/zh${other}`)
    expect(new URL((await attr(page, 'link[hreflang="en"]', 'href'))!).pathname).toBe(`/en${other}`)
    expect(new URL((await attr(page, 'link[hreflang="x-default"]', 'href'))!).pathname).toBe(`/zh${other}`)

    expect(await attr(page, 'meta[property="og:url"]', 'content')).toBe(canonical)
    expect(await attr(page, 'meta[property="og:title"]', 'content')).toBe(p.title)
    expect(await attr(page, 'meta[property="og:description"]', 'content')).toBe(description)
    expect(await attr(page, 'meta[name="twitter:title"]', 'content')).toBe(p.title)
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(1)

    const robots = page.locator('meta[name="robots"]')
    if (p.index) await expect(robots).toHaveCount(0)
    else await expect(robots).toHaveAttribute('content', 'noindex, follow')
  })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const structuredData = async (page: Page): Promise<any[]> =>
  (await page.locator('script[type="application/ld+json"]').allTextContents()).map((x) => JSON.parse(x))

test('a programme description names only the blocks that hold data', async ({ page }) => {
  const description = async (path: string) => {
    await page.goto(path)
    return (await attr(page, 'meta[name="description"]', 'content'))!
  }
  // 101: rules, screening results and placement scores
  const full = await description('/zh/programs/101')
  for (const part of ['國立臺灣大學', '資訊工程學系', '個人申請標準', '篩選結果', '分發分數']) expect(full).toContain(part)
  // 102: placement scores only
  const placed = await description('/zh/programs/102')
  expect(placed).toContain('分發分數')
  expect(placed).not.toContain('個人申請標準')
  expect(placed).not.toContain('篩選結果')
  // 201: nothing stored
  const none = await description('/zh/programs/201')
  expect(none).toContain('中原大學')
  expect(none).toContain('還沒有')
  for (const part of ['個人申請標準', '篩選結果', '分發分數']) expect(none).not.toContain(part)
  // US: the numbers are the school's
  const us = await description('/en/programs/1002')
  expect(us).toContain('Stanford University')
  expect(us).toContain('school-wide')
})

test('a case preview never quotes what the visitor wrote', async ({ page }) => {
  await page.goto('/zh/cases/9001')
  const description = (await attr(page, 'meta[name="description"]', 'content'))!
  expect(description).toBe('國立臺灣大學 資訊工程學系 115 申請案例。使用者投稿，內容為投稿人自述，本站未查證。')
})

test.describe('the way back up', () => {
  test('a programme page leads to its school and to Explore, and says so to search engines', async ({ page }) => {
    await page.goto('/zh/programs/101')
    const crumbs = page.getByRole('navigation', { name: '頁面路徑' })
    await expect(crumbs.getByRole('link')).toHaveText(['探索學校', '國立臺灣大學'])
    await expect(crumbs.getByRole('link', { name: '探索學校' })).toHaveAttribute('href', '/zh/explore')
    await expect(crumbs.getByRole('link', { name: '國立臺灣大學' })).toHaveAttribute('href', '/zh/schools/1')
    // above the title
    const nav = (await crumbs.boundingBox())!
    const h1 = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    expect(nav.y + nav.height).toBeLessThanOrEqual(h1.y + 1)

    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
    expect(ld['@type']).toBe('BreadcrumbList')
    expect(ld.itemListElement.map((i: { position: number; name: string }) => [i.position, i.name])).toEqual([
      [1, '探索學校'],
      [2, '國立臺灣大學'],
      [3, '資訊工程學系'],
    ])
    expect(ld.itemListElement.map((i: { item: string }) => new URL(i.item).pathname)).toEqual([
      '/zh/explore',
      '/zh/schools/1',
      '/zh/programs/101',
    ])
  })

  test('a school page leads to Explore, in the language of the page', async ({ page }) => {
    await page.goto('/en/schools/10')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs.getByRole('link')).toHaveText(['Explore schools'])
    await expect(crumbs.getByRole('link')).toHaveAttribute('href', '/en/explore')
    const ld = (await structuredData(page)).find((d) => d['@type'] === 'BreadcrumbList')!
    expect(ld.itemListElement.map((i: { name: string; item: string }) => [i.name, new URL(i.item).pathname])).toEqual([
      ['Explore schools', '/en/explore'],
      ['Stanford University', '/en/schools/10'],
    ])
  })

  test('a school page describes the school to search engines', async ({ page }) => {
    await page.goto('/en/schools/10')
    expect((await structuredData(page)).find((d) => d['@type'] === 'CollegeOrUniversity')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'CollegeOrUniversity',
      name: 'Stanford University',
      url: 'https://www.stanford.edu/',
      address: { '@type': 'PostalAddress', addressCountry: 'US', addressRegion: 'CA', addressLocality: 'Stanford' },
    })
    await page.goto('/zh/schools/1')
    expect((await structuredData(page)).find((d) => d['@type'] === 'CollegeOrUniversity')).toMatchObject({
      name: '國立臺灣大學',
      alternateName: 'National Taiwan University',
      url: 'https://www.ntu.edu.tw/',
    })
  })

  test('the path wraps on a phone instead of widening the page', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto('/en/programs/1002')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    for (const link of await crumbs.getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24)
  })
})

test.describe('report a mistake from the page it is on', () => {
  for (const [path, label, question] of [
    ['/zh/programs/101', '回報錯誤', '這一頁的資料有錯或缺漏嗎？'],
    ['/zh/schools/1', '回報錯誤', '這一頁的資料有錯或缺漏嗎？'],
    ['/en/schools/10', 'Report a problem', 'Is something on this page wrong or missing?'],
  ] as const) {
    test(`${path} has a link that tells the form which page`, async ({ page }) => {
      await page.goto(path)
      const main = page.getByRole('main')
      await expect(main).toContainText(question)
      const link = main.getByRole('link', { name: label })
      await expect(link).toHaveAttribute('href', `/${path.slice(1, 3)}/report?path=${encodeURIComponent(path)}`)
      await link.click()
      await expect(page).toHaveURL(new RegExp(`/report\\?path=${encodeURIComponent(encodeURIComponent(path)).replace(/%25/g, '%')}$`))
    })
  }
})
