import { test, expect, type Page } from '@playwright/test'
import type { FitData, FitProgram } from '../src/lib/fit/types'

// A long Taiwan list, served in place of /api/fit-data so the shared test database stays small.
const source = { name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/', fetchedAt: '2026-10-30T03:00:00.000Z' }
const row = (id: number, nameZh: string, min: number, o: { instId?: number; field?: string; year?: number } = {}): FitProgram => ({
  id, instId: o.instId ?? 1, nameZh, nameEn: null, field: o.field ?? 'cs', code: null,
  tw: { sieve: { year: o.year ?? 2026, steps: [{ label: 'x', subjects: ['英文'], min }], source }, thresholds: null },
})
const school = (id: number, nameZh: string, nameEn: string) => ({
  id, country: 'TW' as const, nameZh, nameEn, region: null, tuition: null, strengthFields: [], sat: null,
})
const LONG: FitData = {
  institutions: [school(1, '國立臺灣大學', 'National Taiwan University'), school(2, '乙大學', 'B University')],
  programs: [
    // 101 is a real page in the seed, so opening its card works.
    row(101, '資訊工程學系', 3), row(9001, '法律學系', 12, { instId: 2, field: 'law' }), row(9002, '醫學系', 14),
    row(9003, '希望組甲組(文社法)', 5), row(9004, '戲劇學系(女)', 5), row(9005, '改名前的學系', 5, { year: 2024 }),
    ...Array.from({ length: 70 }, (_, i) => row(9100 + i, `測試學系${i}`, 6)),
  ],
}

async function withProfile(page: Page, grades: object | null, long = true) {
  if (long) await page.route('**/api/fit-data?region=tw', (r) => r.fulfill({ json: LONG }))
  await page.goto('/zh/about')
  await page.evaluate(
    (g) => localStorage.setItem('profile:v1', JSON.stringify({ version: 1, grades: g, fields: [] })),
    grades,
  )
}
const tw = (gsat: object) => ({ system: 'tw_gsat', gsat, listening: null })
const tier = (page: Page, name: string) => page.getByRole('group', { name: '分級' }).getByRole('button', { name })
const cards = (page: Page, region: string) => page.getByRole('region', { name: region }).locator('li.card')

test('an empty profile cannot be saved, and an old empty one gets guidance instead of zeros', async ({ page }) => {
  await page.goto('/zh/profile')
  await page.getByRole('button', { name: '儲存並看結果' }).click()
  await expect(page.getByText('請至少填一科學測級分')).toBeVisible()
  await expect(page).toHaveURL(/\/zh\/profile/)
  await withProfile(page, tw({}))
  await page.goto('/zh/results?region=tw')
  await expect(page.getByText('要看台灣校系的分級，請至少填一科學測級分', { exact: false })).toBeVisible()
  await expect(page.getByText('保底')).toHaveCount(0)
})

test('results say what a tier means and separate special and old programmes', async ({ page }) => {
  await withProfile(page, tw({ 英文: 13 }))
  await page.goto('/zh/results?region=tw')
  await expect(page.getByText('通過篩選不等於錄取', { exact: false })).toBeVisible()
  await expect(tier(page, '保底')).toContainText('71')
  await tier(page, '保底').click()
  await expect(cards(page, '保底').first()).toContainText('測試學系')
  await expect(page.getByText('篩選較穩（不等於錄取）')).toBeVisible()
  await expect(page.getByText('需符合特定資格（2）')).toBeVisible()
  await expect(page.getByText('只有舊年度資料（1）')).toBeVisible()
  await page.getByText('需符合特定資格（2）').click()
  await page.getByLabel('女生（1）').check()
  await expect(tier(page, '保底')).toContainText('72')
})

test('filters by school, field and region', async ({ page }) => {
  await withProfile(page, tw({ 英文: 13, 國文: 12, 自然: 12 }))
  await page.goto('/zh/results?region=tw')
  await page.getByLabel('學校或校系名稱').fill('台灣大學 資訊')
  await tier(page, '保底').click()
  await expect(cards(page, '保底')).toHaveCount(1)
  await page.getByRole('button', { name: '清除篩選' }).click()
  await page.getByLabel('科系領域').selectOption('law')
  await expect(tier(page, '保底')).toContainText('0')
  await expect(tier(page, '適中')).toContainText('1')
  await page.getByLabel('科系領域').selectOption('')
  await page.locator('main').getByLabel('地區').selectOption('us')
  await expect(page).toHaveURL(/region=us/)
  await tier(page, '衝刺').click()
  await expect(page.locator('main').getByRole('link', { name: 'Stanford University' })).toBeVisible()
})

for (const width of [375, 1280]) {
  test(`Back returns to the same expanded list and position at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await withProfile(page, tw({ 英文: 13 }))
    await page.goto('/zh/results?region=tw')
    await tier(page, '保底').click()
    await page.getByRole('button', { name: '顯示更多' }).click()
    await page.getByRole('button', { name: '顯示更多' }).click()
    await page.getByRole('button', { name: '顯示更多' }).click()
    await expect(cards(page, '保底')).toHaveCount(71)
    // The largest margin, so the last card.
    const card = page.getByRole('region', { name: '保底' }).getByRole('link', { name: '資訊工程學系' })
    await card.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(500)
    await card.click()
    await expect(page).toHaveURL(/\/zh\/programs\/101/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('資訊工程學系')
    await page.goBack()
    await expect(cards(page, '保底')).toHaveCount(71)
    await expect(card).toBeInViewport()
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(150)
  })
}

test('unsaved changes survive leaving the profile and are announced', async ({ page }) => {
  await withProfile(page, tw({ 英文: 13 }))
  await page.goto('/zh/profile')
  await expect(page.getByLabel('英文')).toHaveValue('13')
  await page.getByLabel('英文').selectOption('15')
  await page.locator('header').getByRole('link', { name: '結果' }).click()
  await expect(page.getByText('個人檔案有還沒儲存的修改', { exact: false })).toBeVisible()
  await expect(page.getByText('你 13 級分', { exact: false }).first()).toBeVisible()
  await page.goto('/zh/profile')
  await expect(page.getByLabel('英文')).toHaveValue('15')
  await expect(page.getByText('有還沒儲存的修改', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: '儲存並看結果' }).click()
  await expect(page).toHaveURL(/\/zh\/results/)
  await expect(page.getByText('個人檔案有還沒儲存的修改', { exact: false })).toHaveCount(0)
  await expect(page.getByText('你 15 級分', { exact: false }).first()).toBeVisible()
})

test('English profile and reasons name the subjects in English', async ({ page }) => {
  await withProfile(page, tw({ 英文: 13 }))
  await page.goto('/en/profile')
  await expect(page.getByLabel('Math A (數學A)')).toBeVisible()
  await page.goto('/en/results?region=tw')
  await expect(page.getByText('English (英文): you have 13, the 2026 minimum was 14 (1 short)').or(page.getByText('English (英文): you have 13, the 2026 minimum was 12 (1 above)')).first()).toBeVisible()
})

test('profile and results are not indexable', async ({ page }) => {
  for (const path of ['/zh/profile', '/en/results']) {
    await page.goto(path)
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  }
})

test('/api/fit-data answers only its two real addresses', async ({ request }) => {
  expect((await request.get('/api/fit-data?region=tw')).status()).toBe(200)
  for (const q of ['?region=tw&z=1', '?z=1&region=tw', '?region=tw&region=tw', '']) {
    expect((await request.get(`/api/fit-data${q}`)).status(), q).toBe(400)
  }
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  for (const path of ['/zh/profile', '/zh/results']) {
    test(`${path} says so once and shows nothing that cannot work`, async ({ page }) => {
      await page.goto(path)
      const main = page.locator('main')
      // getByText skips everything inside <noscript>, so it is looked up by element.
      // One note, the site-wide one, and it names these two pages.
      const note = main.locator('noscript p')
      await expect(note).toHaveCount(1)
      await expect(note).toBeVisible()
      await expect(note).toContainText('個人檔案、結果')
      await expect(note).toContainText('需要開啟 JavaScript')
      await expect(main.getByText('載入中')).not.toBeVisible()
      await expect(main.getByRole('button')).toHaveCount(0)
    })
  }
})

test('a competition in the profile: which programmes ask for it, in results and on the programme page', async ({ page }) => {
  await page.goto('/zh/profile')
  await page.getByRole('combobox', { name: '成績制度' }).selectOption('tw_gsat')
  await page.getByRole('combobox', { name: '英文', exact: true }).selectOption('15')
  await page.getByRole('button', { name: '新增實戰項目' }).click()
  await expect(page.getByText('對應官方審查項目：競賽表現')).toBeVisible()
  await page.getByLabel('第 1 項 名稱').fill('Wharton Global High School Investment Competition')
  await page.getByRole('button', { name: '儲存並看結果' }).click()
  await expect(page).toHaveURL(/results/)
  await expect(page.getByText(/官方審查項目的競賽表現。目前清單裡有 1 個台灣校系/)).toBeVisible()
  await page.getByRole('checkbox', { name: '只看這些校系' }).check()
  await page.goto('/zh/programs/101')
  await expect(page.locator('main')).toContainText('第二階段指定要看競賽表現（你有填）；審查資料占甄選總成績 50%')
  await expect(page.locator('#apply')).toContainText('多元表現：高中自主學習計畫與成果、競賽表現、多元表現綜整心得')
  await expect(page.locator('#apply')).toContainText('其他：自傳')
  await page.goto('/en/programs/101')
  await expect(page.locator('#apply')).toContainText('competition results')
})
