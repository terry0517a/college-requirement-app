import { test, expect } from '@playwright/test'

test('a capitalised locale lands on the same page in lower case', async ({ page }) => {
  for (const [from, to] of [['/ZH', '/zh'], ['/EN', '/en'], ['/ZH/explore?q=a', '/zh/explore?q=a']]) {
    const res = await page.goto(from)
    expect(res!.status(), from).toBe(200)
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(to)
  }
})
