import { test, expect } from '@playwright/test'

test('a technical university programme: rules, past minimums, nothing about routes it has no part in', async ({ page }) => {
  await page.goto('/zh/programs/202')
  const main = page.locator('main')
  await expect(page.getByRole('heading', { name: '四技申請入學（技專校院招聯會）' })).toBeVisible()
  await expect(main).toContainText('英文 ×1、數學A ×1')
  const minimums = page.getByRole('table', { name: '歷年第一階段最低標準' })
  await expect(minimums.getByRole('row', { name: /2026/ })).toContainText('80')
  await expect(minimums.getByRole('row', { name: /2026/ })).toContainText('62.67')
  await expect(minimums.getByRole('row', { name: /2025/ })).toContainText('76.67')
  await expect(page.getByRole('heading', { name: /個人申請|分發入學/ })).toHaveCount(0)
  await expect(main.getByRole('link', { name: '115' }).first()).toHaveAttribute('href', /jctv\.ntut\.edu\.tw/)
})

test('English: the translated name says so and keeps the Chinese one', async ({ page }) => {
  await page.goto('/en/programs/202')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Department of Industrial Management')
  await expect(page.locator('main')).toContainText('工業管理系 · English name translated by this site')
  await page.goto('/zh/programs/202')
  await expect(page.locator('main')).not.toContainText('Department of Industrial Management')
  await page.goto('/en/about')
  await expect(page.locator('main')).toContainText('The Chinese name is the official one.')
})

test('繁星推薦: both rounds, the order of comparison and the standards', async ({ page }) => {
  await page.goto('/zh/programs/103')
  const star = page.locator('#star')
  await expect(star.getByRole('heading', { name: '繁星推薦（甄選會）' })).toBeVisible()
  await expect(star).toContainText('國文 前標（12 級分）、英聽 A級')
  await expect(star.getByRole('row', { name: /在校學業/ })).toContainText('19%')
  await expect(star.getByRole('row', { name: /在校學業/ })).toContainText('2%')
})

test('school page: city and tuition with their own source', async ({ page }) => {
  await page.goto('/zh/schools/1')
  await expect(page.locator('#summary')).toContainText('臺北市')
  await expect(page.locator('#costs')).toContainText('新臺幣 24,580 元')
  await expect(page.locator('#costs')).toContainText('新臺幣 38,620 元')
  await expect(page.locator('#costs')).toContainText('教育部')
  await page.goto('/en/schools/1')
  await expect(page.locator('#summary')).toContainText('Taipei')
})

test('a technical university programme gets a tier from the weighted average', async ({ page }) => {
  await page.goto('/zh/profile')
  await page.getByLabel('英文').selectOption('15')
  await page.getByLabel('數學A').selectOption('15')
  await page.getByLabel('資訊').check()
  await page.getByRole('button', { name: '儲存並看結果' }).click()
  await expect(page).toHaveURL(/\/zh\/results/)
  await page.goto('/zh/programs/202')
  await expect(page.locator('main')).toContainText('保底')
  await expect(page.locator('main')).toContainText('你的學測加權平均 100，2026 年最低 80')
})
