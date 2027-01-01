import { test, expect, type Page } from '@playwright/test'

// Seed only (tests/fixtures/seed.sql): NTU has 資訊工程學系, 醫學系 and 歷史學系.

const cards = (page: Page) => page.locator('main ul > li:has(h2)')
const form = (page: Page) => page.locator('main form')
const header = (page: Page) => page.locator('header select')

/** The header is in the static HTML; a choice made before it is hydrated has no effect. */
async function chooseRegion(page: Page, region: string) {
  await expect(async () => {
    await header(page).selectOption('us')
    await header(page).selectOption(region)
    await expect(page).toHaveURL(new RegExp(`region=${region}`), { timeout: 1000 })
  }).toPass()
}

test('台大資工 finds NTU with the programme on the card', async ({ page }) => {
  await page.goto('/zh/explore?q=' + encodeURIComponent('台大資工'))
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).toContainText('國立臺灣大學')
  await expect(cards(page).getByRole('link', { name: '資訊工程學系' })).toBeVisible()
})

test('a Taiwanese card has no tuition line and names an admission source', async ({ page }) => {
  await page.goto('/zh/explore?region=tw&q=NTU')
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).first()).not.toContainText('學費')
  await expect(cards(page).first()).toContainText('來源：大學')
})

test('changing the header region updates the form, which then keeps the choice', async ({ page }) => {
  await page.goto('/zh')
  await page.getByRole('main').getByRole('link', { name: /^美國/ }).click()
  await expect(form(page).getByLabel('地區')).toHaveValue('us')
  await chooseRegion(page, 'tw')
  await expect(form(page).getByLabel('地區')).toHaveValue('tw')
  await form(page).getByRole('button', { name: '套用篩選' }).click()
  await expect(page).toHaveURL(/region=tw/)
  await expect(cards(page).first()).toContainText('台灣')
})

test('the field box follows the field that was picked on the home page', async ({ page }) => {
  await page.goto('/zh')
  await page.getByRole('main').getByRole('link', { name: '法律', exact: true }).click()
  await expect(form(page).getByLabel('科系領域')).toHaveValue('law')
  await page.locator('header').getByRole('link', { name: /University Finder/ }).click()
  await page.getByRole('main').getByRole('link', { name: '資訊', exact: true }).click()
  await expect(page).toHaveURL(/field=cs/)
  await expect(form(page).getByLabel('科系領域')).toHaveValue('cs')
})

test('the header region is the one applied, and keeps keyword and field', async ({ page }) => {
  await page.goto('/zh/explore?q=' + encodeURIComponent('資工') + '&field=cs&page=2')
  await expect(header(page)).toHaveValue('all')
  await chooseRegion(page, 'tw')
  const url = new URL(page.url())
  expect(url.searchParams.get('q')).toBe('資工')
  expect(url.searchParams.get('field')).toBe('cs')
  expect(url.searchParams.get('page')).toBeNull()
  await expect(header(page)).toHaveValue('tw')
  // The nav link applies no region, whatever was chosen before.
  await page.locator('header').getByRole('link', { name: '探索' }).click()
  await expect(page).toHaveURL(/\/zh\/explore$/)
  await expect(header(page)).toHaveValue('all')
  await expect(form(page).getByLabel('地區')).toHaveValue('all')
  await page.reload()
  await expect(header(page)).toHaveValue('all')
})

test('back shows the filters of that page, not half-changed ones', async ({ page }) => {
  await page.goto('/zh/explore')
  await form(page).getByLabel('地區').selectOption('us')
  await form(page).getByRole('button', { name: '套用篩選' }).click()
  await expect(page).toHaveURL(/region=us/)
  await page.goBack()
  await expect(page).toHaveURL(/\/zh\/explore$/)
  await expect(form(page).getByLabel('地區')).toHaveValue('all')
  // Same for a page left through a link inside the site.
  await form(page).getByLabel('公私立').selectOption('public')
  await cards(page).first().getByRole('link').first().click()
  await expect(page).toHaveURL(/\/schools\//)
  await page.goBack()
  await expect(form(page).getByLabel('公私立')).toHaveValue('')
})

test('a page past the end shows the last page with one label', async ({ page }) => {
  await page.goto('/zh/explore?page=99999')
  await expect(cards(page)).toHaveCount(9)
  await expect(page.getByText(/第 \d+ 頁／共 \d+ 頁/)).toHaveCount(1)
  await expect(page.getByText('第 2 頁／共 2 頁')).toBeVisible()
})

test('tuition and size never empty a Taiwan search', async ({ page }) => {
  await page.goto('/zh/explore?region=tw&size=large&maxTuition=100&q=NTU')
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByText('這次沒有套用')).toBeVisible()
  await expect(form(page).getByText('只適用美國學校，選台灣時不會套用')).toHaveCount(2)
})

test('the empty state says which filter is in the way', async ({ page }) => {
  await page.goto('/zh/explore?control=private&q=' + encodeURIComponent('台大'))
  await expect(page.getByText('找不到符合「台大」的學校或科系。')).toBeVisible()
  await page.getByRole('link', { name: '不限「公私立：私立」（1 所）' }).click()
  await expect(cards(page).first()).toContainText('國立臺灣大學')
})

test('the empty state offers the school when only the programme is missing, and examples', async ({ page }) => {
  await page.goto('/zh/explore?q=' + encodeURIComponent('台大獸醫'))
  await expect(page.getByRole('link', { name: '看「台大」' })).toBeVisible()
  await page.goto('/en/explore?q=zzzz')
  await expect(page.getByText('No school or program matches “zzzz”.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'MIT', exact: true })).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('a search shows the count and the first card without scrolling', async ({ page }) => {
    await page.goto('/zh/explore')
    await expect(form(page).getByLabel('地區')).toBeHidden()
    await form(page).getByLabel('關鍵字').fill('資訊工程')
    await form(page).getByRole('button', { name: '搜尋' }).click()
    await expect(page).toHaveURL(/q=/)
    await expect(page.getByText('共 1 所學校')).toBeInViewport()
    await expect(cards(page).first().getByRole('heading')).toBeInViewport()
  })

  test('more filters folds out and in, and marks its panel for browsers that miss the change', async ({ page }) => {
    await page.goto('/zh/explore')
    const more = form(page).getByText('更多篩選')
    const panel = form(page).locator('details + div')
    await more.click()
    await expect(form(page).getByLabel('科系領域')).toBeVisible()
    await expect(panel).toHaveAttribute('data-open', '')
    await more.click()
    await expect(form(page).getByLabel('科系領域')).toBeHidden()
    await expect(panel).not.toHaveAttribute('data-open')
  })

  test('with filters unfolded the page moves down to the results', async ({ page }) => {
    await page.goto('/zh/explore')
    await form(page).getByText('更多篩選').click()
    await form(page).getByLabel('地區').selectOption('us')
    await form(page).getByRole('button', { name: '套用篩選' }).click()
    await expect(page).toHaveURL(/region=us/)
    await expect(form(page).getByLabel('地區')).toHaveValue('us')
    await expect(page.getByText('共 2 所學校')).toBeInViewport()
    await expect(cards(page).first().getByRole('heading')).toBeInViewport()
  })

  test('controls are at least 44 px tall', async ({ page }) => {
    await page.goto('/zh/explore?field=cs')
    for (const el of await form(page).locator('input:visible, select:visible, button:visible, summary:visible, a:visible').all()) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  })
})
