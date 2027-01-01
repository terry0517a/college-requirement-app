import type { Page } from '@playwright/test'

/**
 * Sets the text in a font as wide as the ones on phones (Roboto, San Francisco). Without it the
 * page uses the font of the computer that runs the tests, and the one on a bare Linux machine is
 * about a sixth wider: where a line breaks would depend on the machine. Liberation Sans has the
 * widths of Arial and comes with the browser's packages on Linux.
 */
export async function usePhoneFont(page: Page) {
  await page.addStyleTag({ content: ':root { --font-sans: Arial, "Liberation Sans", sans-serif }' })
  await page.evaluate(() => document.fonts.ready)
}
