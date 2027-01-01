import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'
import { usePhoneFont } from './phone-font'

// A large Taiwanese school, built on a seed school that nothing else looks at (so the number of
// schools in the explore tests does not change). Runs in one worker: the rows are shared.
test.describe.configure({ mode: 'serial' })

const SCHOOL = 31
const FIRST = 8001
const LAST = 8160

async function withSql(fn: (sql: postgres.Sql) => Promise<unknown>) {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is needed for the school list fixture')
  const name = new URL(url).pathname.slice(1)
  if (!name.endsWith('_test')) throw new Error(`refusing to add fixtures: "${name}" does not end with _test`)
  const sql = postgres(url, { max: 1 })
  try {
    await fn(sql)
  } finally {
    await sql.end()
  }
}

const clean = (sql: postgres.Sql) => sql.begin(async (tx) => {
  await tx`delete from admission_stat where program_id between ${FIRST} and ${LAST}`
  await tx`delete from admission_requirement where program_id between ${FIRST} and ${LAST}`
  await tx`delete from program where id between ${FIRST} and ${LAST}`
})

const LONG = [
  '國際事務與外交學士學位學程(青年儲蓄帳戶組·全英語授課·桃園校區)',
  '媒體傳達設計學系動畫影像設計組(青年儲蓄帳戶組)(臺北校區)',
  '電腦動畫學士學位學程3D動畫製作及視覺特效組(高雄校區)',
]
const FIELDS = ['agriculture', 'architecture', 'social_science', 'law', 'education', 'arts', 'communication', null]

test.beforeAll(async () => {
  await withSql(async (sql) => {
    await clean(sql)
    const rows = Array.from({ length: LAST - FIRST + 1 }, (_, i) => ({
      id: FIRST + i,
      institution_id: SCHOOL,
      name_zh: i === 0 ? '資源工程學系' : (LONG[i - 1] ?? `景觀設計學系${i}組`),
      field_code: FIELDS[i % FIELDS.length],
      source_id: 2,
      source_url: 'https://www.uac.edu.tw/',
      fetched_at: '2026-10-30T03:00:00Z',
    }))
    await sql`insert into program ${sql(rows)}`
    // The last ten only have 2024.
    await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
      select id, case when id > ${LAST - 10} then 2024 else 2027 end, 'tw_apply', 'tw_gsat', '{}'::jsonb, 3, 'https://www.cac.edu.tw/', now()
      from program where id between ${FIRST} and ${LAST}`
    await sql`insert into admission_stat (program_id, year, pathway, subjects, sieve, source_id, source_url, fetched_at)
      select id, 2026, 'tw_apply', '[]'::jsonb, '[{"order":1,"label":"x","subjects":["國文"],"min_score":"10"}]'::jsonb, 3, 'https://www.cac.edu.tw/', now()
      from program where id between ${FIRST} and ${FIRST + 60}`
    await sql`insert into admission_stat (program_id, year, pathway, min_score, subjects, source_id, source_url, fetched_at)
      select id, 2026, 'tw_distribution', 428.75, '[]'::jsonb, 2, 'https://www.uac.edu.tw/', now()
      from program where id between ${FIRST} and ${FIRST + 90}`
  })
})
test.afterAll(() => withSql(clean))

/** Elements inside the block that stick out of the viewport. */
const cutOff = (page: Page, selector: string) =>
  page.locator(selector).evaluate((root) =>
    [...root.querySelectorAll('table, th, td, a, button, input, summary')]
      .filter((el) => !el.closest('thead') || getComputedStyle(el.closest('thead')!).position !== 'absolute')
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.right > document.documentElement.clientWidth + 0.5 || r.left < 0)
      })
      .map((el) => el.outerHTML.slice(0, 120)),
  )

for (const locale of ['zh', 'en']) {
  for (const width of [320, 375]) {
    test(`${locale} ${width}px: each program is a compact row with nothing cut off`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`/${locale}/schools/${SCHOOL}`)
      expect(await cutOff(page, '#admissions')).toEqual([])
      await usePhoneFont(page)
      const row = page.locator('#admissions tbody tr', { hasText: '資源工程學系' })
      const [name, field, ...marks] = await Promise.all(
        [row.locator('th'), ...(await row.locator('td').all())].map(async (c) => (await c.boundingBox())!),
      )
      expect(field.y).toBeGreaterThanOrEqual(name.y + name.height - 1)
      expect(marks).toHaveLength(3)
      expect(marks[0].y).toBeGreaterThanOrEqual(field.y + field.height - 1)
      for (const m of marks) expect(m.y, 'the marks share one line').toBe(marks[0].y)
      await expect(row).toContainText('428.75 (2026)')
    })

    test(`${locale} ${width}px: US admission table shows every number`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`/${locale}/schools/10`)
      expect(await cutOff(page, '#admissions')).toEqual([])
      expect(await cutOff(page, '#costs')).toEqual([])
      await expect(page.locator('#admissions').getByText('1510–1580')).toBeVisible()
      // Statistics stay on one line instead of breaking inside the number.
      const lines = await page.locator('#costs dd').evaluateAll((all) =>
        all.map((dd) => {
          const text = document.createRange()
          text.selectNodeContents(dd)
          return text.getClientRects().length
        }),
      )
      expect(lines).toEqual([1, 1, 1])
      await expect(page.locator('#admissions').getByText('34–35').first()).toBeVisible()
    })
  }
}

test('typing 資工 and using a field chip narrow the list', async ({ page }) => {
  await page.goto(`/zh/schools/${SCHOOL}`)
  const list = page.locator('#admissions')
  // 160 + the seed program, minus the ten with only old data.
  await expect(list.getByRole('status')).toHaveText('顯示 151／151 個校系')
  await list.getByRole('searchbox', { name: '找校系' }).fill('資工')
  await expect(list.getByRole('status')).toHaveText('顯示 1／151 個校系')
  await expect(list.getByRole('link', { name: '資源工程學系' })).toBeVisible()
  await list.getByRole('searchbox').fill('')
  await list.getByRole('button', { name: /^法律/ }).click()
  await expect(list.getByRole('status')).toHaveText(/^顯示 (19|20)／151 個校系$/)
})

test('programs with only old data sit in a closed group', async ({ page }) => {
  await page.goto(`/zh/schools/${SCHOOL}`)
  const summary = page.getByText('只有舊年度資料的校系（10）').locator('visible=true')
  await expect(summary).toBeVisible()
  await expect(page.getByRole('link', { name: '景觀設計學系159組' })).toBeHidden()
  await summary.click()
  await expect(page.getByRole('link', { name: '景觀設計學系159組' })).toBeVisible()
})

for (const width of [768, 1280]) {
  test(`${width}px: the header row stays in view while scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(`/zh/schools/${SCHOOL}`)
    await page.locator('#admissions tbody tr').nth(80).scrollIntoViewIfNeeded()
    const head = page.locator('#admissions thead th').first()
    await expect(head).toBeInViewport({ ratio: 1 })
    // Not covered by the sticky section links.
    const onTop = await head.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    expect(onTop).toBe(true)
  })
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the full list is there and the filter is not', async ({ page }) => {
    await page.goto(`/zh/schools/${SCHOOL}`)
    await expect(page.locator('#admissions table').first().locator('tbody tr')).toHaveCount(151)
    await expect(page.locator('#admissions input[type=search]')).toBeHidden()
  })
})

test('the program filter and the region menu wait for the scripts instead of losing the first choice', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/zh/explore', { waitUntil: 'commit' })
  const region = page.getByLabel('地區').first()
  await expect(region).toBeVisible()
  await expect(region).toBeDisabled()
  release()
  await region.selectOption('tw')
  await expect(page).toHaveURL(/region=tw/)
})
