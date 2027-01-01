import { test, expect, type Page } from '@playwright/test'
import { usePhoneFont } from './phone-font'

test('add two programs, see the tray, compare in two columns', async ({ page }) => {
  await page.goto('/zh/programs/101')
  await page.getByRole('button', { name: '加入比較' }).click()
  await page.goto('/zh/programs/1002')
  await page.getByRole('button', { name: '加入比較' }).click()
  await expect(page.getByText('已選 2 個校系')).toBeVisible()
  await page.getByRole('link', { name: '開始比較' }).click()
  await expect(page).toHaveURL(/\/zh\/compare\?ids=101,1002$/)
  await expect(columns(page)).toHaveCount(3) // blank corner + 2
})

test('/compare without ids picks up the stored list', async ({ page }) => {
  await page.goto('/zh/programs/101')
  await page.getByRole('button', { name: '加入比較' }).click()
  await page.goto('/zh/programs/1002')
  await page.getByRole('button', { name: '加入比較' }).click()
  await page.goto('/zh/compare')
  await expect(columns(page)).toHaveCount(3)
  await expect(page).toHaveURL(/\/zh\/compare\?ids=101,1002$/)
})

test('one id asks for a second', async ({ page }) => {
  await page.goto('/zh/compare?ids=101')
  await expect(page.getByText('請至少選擇 2 個校系才能比較。')).toBeVisible()
})

test('duplicate and invalid ids collapse to two columns', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,101,abc,1002')
  await expect(columns(page)).toHaveCount(3)
})

// Only what is on screen: the page left behind stays in the document, hidden, with headers of its own.
const columns = (page: Page) => page.locator('thead th[scope="col"]').locator('visible=true')
const row = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
const storeList = (page: Page, ids: number[]) =>
  page.addInitScript((v) => {
    if (!sessionStorage.getItem('stored')) localStorage.setItem('compare:v1', v)
    sessionStorage.setItem('stored', '1')
  }, JSON.stringify(ids))
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('compare:v1'))

test('remove a column: address and table follow, Back brings it back', async ({ page }) => {
  await storeList(page, [101, 102, 1002])
  await page.goto('/zh/compare?ids=101,102,1002')
  await expect(columns(page)).toHaveCount(4)
  await page.getByRole('link', { name: '移除 醫學系' }).click()
  await expect(page).toHaveURL(/\/zh\/compare\?ids=101,1002$/)
  await expect(columns(page)).toHaveCount(3)
  await expect(page.locator('thead')).not.toContainText('醫學系')
  expect(await stored(page)).toBe('[101,1002]')
  await page.goBack()
  await expect(page).toHaveURL(/\?ids=101,102,1002$/)
  await expect(columns(page)).toHaveCount(4)
  await expect.poll(() => stored(page)).toBe('[101,102,1002]')
})

test('removing down to one program asks for a second', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,102')
  await page.getByRole('link', { name: '移除 資訊工程學系' }).click()
  await expect(page).toHaveURL(/\/zh\/compare\?ids=102$/)
  await expect(page.getByText('請至少選擇 2 個校系才能比較。')).toBeVisible()
  await expect(page.locator('main table')).toHaveCount(0)
})

test('clear empties the table and the stored list, Back brings the set back', async ({ page }) => {
  await storeList(page, [101, 1002])
  await page.goto('/zh/compare?ids=101,1002')
  await page.locator('main').getByRole('link', { name: '清空' }).click()
  await expect(page.getByText('請至少選擇 2 個校系才能比較。')).toBeVisible()
  await expect(page).toHaveURL(/\/zh\/compare\?ids=$/)
  expect(await stored(page)).toBe('[]')
  await page.goBack()
  await expect(page).toHaveURL(/\?ids=101,1002$/)
  await expect(columns(page)).toHaveCount(3)
  await expect.poll(() => stored(page)).toBe('[101,1002]')
})

test('the compare bar is hidden on the comparison page only', async ({ page }) => {
  await storeList(page, [101, 1002])
  await page.goto('/zh/programs/101')
  await page.getByRole('link', { name: '開始比較' }).click()
  await expect(columns(page)).toHaveCount(3)
  await expect(page.getByRole('link', { name: '開始比較' })).toHaveCount(0)
  await expect(page.getByText('已選 2 個校系')).toHaveCount(0)
  await page.locator('thead').getByRole('link', { name: '資訊工程學系', exact: true }).click()
  await expect(page.getByText('已選 2 個校系')).toBeVisible()
})

test('without a profile the fit row links to the profile page', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,1002')
  const prompts = row(page, '適配度').getByRole('link', { name: '填寫成績後顯示' })
  await expect(prompts).toHaveCount(2)
  await prompts.first().click()
  await expect(page).toHaveURL(/\/zh\/profile$/)
})

test('each score and each source is shown once', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,102')
  const steps = row(page, '錄取要求').locator('li')
  await expect(steps).toHaveText(['第 1 階段：英文＋自然　最低 26', '第 2 階段：數學A　最低 15'])
  const cell = row(page, '來源').locator('td').first()
  await expect(cell.getByText('大學考試入學分發委員會')).toHaveCount(1)
  await expect(cell.getByText('抓取日期')).toHaveCount(await cell.locator('li').count())
  await page.goto('/en/compare?ids=101,102')
  await expect(row(page, 'Admission requirements').locator('li').first()).toHaveText('Step 1: English + Science, min. 26')
})

test('the screening year is an academic year with its year of entry', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,102')
  await expect(row(page, '錄取要求').locator('td').first()).toContainText('115 學年度（2026 年入學）・篩選結果')
  await page.goto('/en/compare?ids=101,102')
  await expect(row(page, 'Admission requirements').locator('td').first()).toContainText('2026 entry (ROC year 115) · Screening results')
})

test('a whole-school US entry names the school once and says why scores are missing', async ({ page }) => {
  await page.goto('/zh/compare?ids=1101,101')
  await expect(page.locator('main table').getByText('Test-Optional College')).toHaveCount(1)
  await expect(row(page, '學校').locator('td').first()).toHaveText('全校資料')
  await expect(row(page, '錄取要求').locator('td').first()).toHaveText('College Scorecard 沒有這所學校的 SAT／ACT 分數')
})

test('research fields are named in the language of the page', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,1002')
  const zh = page.locator('tr', { hasText: '強項前三領域' })
  await expect(zh).toContainText('醫學')
  await expect(zh).toContainText('資訊科學')
  await expect(zh).not.toContainText('Computer Science')
  await page.goto('/en/compare?ids=101,1002')
  await expect(page.locator('tr', { hasText: 'Top 3 research fields' })).toContainText('Computer Science')
})

test('the comparison is not indexed, its links are followed', async ({ page }) => {
  await page.goto('/zh/compare?ids=101,102')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
})

// Every column must lie inside the frame, and the frame inside the window.
async function widths(page: Page) {
  return page.locator('main table').evaluate((t) => {
    // Words and numbers that continue on the next line (Chinese may wrap anywhere, so it is left out).
    const splitWords = (root: Element) => {
      const out: string[] = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        for (const m of n.textContent!.matchAll(/[A-Za-z0-9.,$%]+/g)) {
          const range = document.createRange()
          range.setStart(n, m.index)
          range.setEnd(n, m.index + m[0].length)
          if (new Set([...range.getClientRects()].map((b) => b.top)).size > 1) out.push(m[0])
        }
      return out
    }
    const frame = t.parentElement!
    return {
      window: window.innerWidth,
      page: document.documentElement.scrollWidth,
      right: frame.getBoundingClientRect().right,
      frame: frame.clientWidth,
      table: t.getBoundingClientRect().width,
      columns: [...t.querySelectorAll('thead th')].map((c) => c.getBoundingClientRect().right),
      // a cell whose content is wider than itself would be cut or run into its neighbour
      spills: [...t.querySelectorAll('th, td')].filter((c) => c.scrollWidth > c.clientWidth + 1).length,
      split: splitWords(t),
    }
  })
}

for (const locale of ['zh', 'en']) {
  for (const [width, ids] of [
    [320, '101,1002'],
    [375, '101,1002'],
    [768, '101,102,1002,1101'],
    [1280, '101,102,1002,1101'],
  ] as const) {
    test(`${ids.split(',').length} columns fit at ${width} px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`/${locale}/compare?ids=${ids}`)
      await expect(columns(page)).toHaveCount(ids.split(',').length + 1)
      const w = await widths(page)
      expect(w.page).toBeLessThanOrEqual(w.window)
      expect(w.right).toBeLessThanOrEqual(w.window)
      expect(w.table).toBeLessThanOrEqual(w.frame + 0.5)
      expect(Math.max(...w.columns)).toBeLessThanOrEqual(w.right)
      expect(w.spills).toBe(0)
      await usePhoneFont(page)
      expect((await widths(page)).split).toEqual([])
    })
  }
}

test('four programs on a phone: two whole columns, fixed labels, and a way to the others', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/zh/compare?ids=101,102,1002,1101')
  await expect(page.getByText('第 1–2 個，共 4 個')).toBeVisible()
  const w = await widths(page)
  expect(w.columns[2]).toBeCloseTo(w.right - 1, 0) // the second program ends exactly at the frame
  const label = page.getByRole('rowheader', { name: '學校', exact: true })
  const x = (await label.boundingBox())!.x
  await page.getByRole('button', { name: '看右邊的校系' }).click()
  await expect(page.getByText('第 3–4 個，共 4 個')).toBeVisible()
  await expect(columns(page).nth(4)).toBeInViewport({ ratio: 1 })
  expect((await label.boundingBox())!.x).toBeCloseTo(x, 0)
  await expect(page.getByRole('button', { name: '看右邊的校系' })).toBeDisabled()
  // Removing while scrolled to the end must not leave the counter past the last program.
  await page.getByRole('link', { name: '移除 Test-Optional College' }).click()
  await expect(page.getByText('第 2–3 個，共 3 個')).toBeVisible()
})

// On a slow phone the page shows seconds before its scripts run. A tap in that time used to be lost
// without a word, and the comparison then opened with a program missing.
test('a program added before the scripts have run is not lost', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/zh/programs/101', { waitUntil: 'commit' })
  const button = page.getByRole('button', { name: '加入比較' })
  await expect(button).toBeVisible()
  await expect(button).toBeDisabled()
  release()
  await button.click()
  await expect(page.getByText('已選 1 個校系')).toBeVisible()
})
