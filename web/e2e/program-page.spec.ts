import { test, expect, type Page } from '@playwright/test'
import postgres from 'postgres'

// Rows the seed does not have: a department split over two pages, a music programme and a name
// that stopped appearing. They are inserted once, so this file runs in a single worker.
test.describe.configure({ mode: 'default' })

const MED = 8201
const MED_PAID = 8202
const MUSIC = 8203
const OLD = 8204
const LONG_NAME = '國際事務與外交學士學位學程(青年儲蓄帳戶組·全英語授課·桃園校區)'

async function withSql(fn: (sql: postgres.Sql) => Promise<unknown>) {
  const url = process.env.E2E_FIXTURE_URL ?? process.env.DATABASE_WRITE_URL ?? process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('refusing to write fixtures: not a *_test database')
  const sql = postgres(url, { max: 1 })
  try {
    await fn(sql)
  } finally {
    await sql.end()
  }
}

const clean = async (sql: postgres.Sql) => {
  await sql`delete from admission_requirement where program_id between 8201 and 8210`
  await sql`delete from admission_stat where program_id between 8201 and 8210`
  await sql`delete from program where id between 8201 and 8210`
}

test.beforeAll(() =>
  withSql(async (sql) => {
    await clean(sql)
    const cac = (doc: string) => `https://www.cac.edu.tw/test/${doc}`
    const names: [number, string, string][] = [
      [MED, '醫學系', 'health'],
      [MED_PAID, '醫學系(自費)', 'health'],
      [MUSIC, '音樂學系(鋼琴)', 'arts'],
      [OLD, LONG_NAME, 'social_science'],
    ]
    for (const [id, name, field] of names)
      await sql`insert into program (id, institution_id, name_zh, field_code, source_id, source_url, fetched_at)
        values (${id}, 2, ${name}, (select code from field where code = ${field}), 3, 'https://www.cac.edu.tw/', '2026-12-15T03:00:00Z')`

    const requirement = async (id: number, year: number, r: postgres.JSONValue) =>
      sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
        values (${id}, ${year}, 'tw_apply', 'tw_gsat', ${sql.json(r)}, 3, ${cac(`rules-${id}-${year}`)}, ${`${year - 1}-11-07T03:00:00Z`})`
    const base = { cac_code: '001242', group: null, gender: null, extra: {} }
    const multipliers = { 國文: '6', 社會: '3', 自然: '3', 數學A: '3', 學測科目組合: '10' }
    await requirement(MED, 2027, {
      ...base,
      quota: 51,
      thresholds: { 國文: '頂標', 社會: '頂標', 自然: '頂標', 數學A: '頂標', 英聽: 'A級' },
      multipliers,
      combos: [{ label: '國英數A自', multiplier: '10' }],
      stage2: {
        gsat_weights: {},
        stage1_pct: 0,
        tiebreak_order: ['生物+化學實作', '口試', '生物+化學筆試'],
        review_items: '修課紀錄(A)、課程學習成果(D)、多元表現(F、I、L、M、N)、學習歷程自述(O、P、Q)、其他(R.師長推薦函2封)',
        exam_date: '116.5.15 116.5.22',
        expected_candidates: 102,
        fee: 1500,
        website: 'https://reg.aca.example.edu.tw/116app.asp',
        items: [
          { name: '審查資料', threshold: '70分', pct: 10 },
          { name: '生物+化學筆試', threshold: null, pct: 10 },
          { name: '口試', threshold: null, pct: 40 },
          { name: '生物+化學實作', threshold: null, pct: 40 },
        ],
      },
      sources: { rules_page: cac('rules-page') },
    })
    await requirement(MED, 2026, { ...base, quota: 47, thresholds: { 國文: '前標' }, multipliers })
    await requirement(MUSIC, 2026, {
      ...base,
      group: '音樂校系',
      quota: 19,
      sieve_partial: true,
      thresholds: { 國文: '後標', 英文: '後標' },
      multipliers: {},
      extra: { 主修樂器: '鋼琴', 術科主修倍率: '2.5', 術科主修檢定: '均標' },
      sources: { sieve_image: cac('image.png') },
    })
    await requirement(OLD, 2024, { ...base, quota: 5, thresholds: { 國文: '均標' }, multipliers: {} })
    await requirement(OLD, 2025, { ...base, quota: 5, thresholds: { 國文: '均標' }, multipliers: {} })

    const sieve = async (id: number, year: number, tiebreak: string | null, steps: [string, string[], string][]) =>
      sql`insert into admission_stat (program_id, year, pathway, subjects, tiebreak, sieve, source_id, source_url, fetched_at)
        values (${id}, ${year}, 'tw_apply', '[]', ${tiebreak},
          ${sql.json(steps.map(([name, subjects, min_score], i) => ({ order: i + 1, label: `${name}${min_score}`, subjects, min_score })))},
          3, ${cac(`sieve-${year}.png`)}, ${year === 2025 ? '2026-12-15T03:00:00Z' : '2026-11-06T03:00:00Z'})`
    await sieve(MED, 2026, '同級分超額篩選', [
      ['國文', ['國文'], '13'],
      ['(數學A+社會+自然)', ['數學A', '社會', '自然'], '43'],
      ['國英數A社自', ['國文', '英文', '數學A', '社會', '自然'], '58'],
    ])
    for (const year of [2025, 2024])
      await sieve(MED, year, '同級分超額篩選', [
        ['國文', ['國文'], '14'],
        ['國英數A自', ['國文', '英文', '數學A', '自然'], '58'],
        ['自然', ['自然'], '15'],
      ])
    await sieve(MUSIC, 2026, null, [['主修', [], '84.36']])
    await sieve(MUSIC, 2025, null, [['主修', [], '84.64']])

    for (const [year, score, extra] of [[2026, 228, []], [2025, 288, [{ subject: '英', weight: 1 }]], [2024, 287, [{ subject: '英', weight: 1.25 }]]] as const)
      await sql`insert into admission_stat (program_id, year, pathway, min_score, admitted_count, subjects, source_id, source_url, fetched_at)
        values (${MED_PAID}, ${year}, 'tw_distribution', ${score}, 47,
          ${sql.json([...['生', '化', '數甲', '物'].map((subject) => ({ subject, weight: 1 })), ...extra])},
          2, ${`https://www.uac.edu.tw/test/${year}.pdf`}, '2026-12-16T03:00:00Z')`
  }),
)

test.afterAll(() => withSql(clean))

/** Nothing on the page is wider than the screen, and no table hides part of itself in a scroller. */
async function expectNothingCut(page: Page) {
  const problems = await page.evaluate(() => {
    const out: string[] = []
    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    for (const table of document.querySelectorAll('main table')) {
      const box = table.parentElement!
      if (box.scrollWidth > box.clientWidth) out.push(`${table.querySelector('caption')?.textContent}: ${box.scrollWidth} > ${box.clientWidth}`)
      for (const el of table.querySelectorAll('td, th, td *, th *')) {
        // On phones the header row is only there for screen readers.
        if (el.closest('thead')?.getBoundingClientRect().width === 1) continue
        const r = el.getBoundingClientRect()
        if (r.width > 1 && (r.right > width || r.left < 0)) out.push(`cut: ${el.textContent}`)
      }
    }
    return out
  })
  expect(problems, page.url()).toEqual([])
}

for (const width of [320, 375, 768]) {
  test(`no value is cut at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const locale of ['zh', 'en'])
      for (const id of [MED, MED_PAID, MUSIC, OLD, 101]) {
        await page.goto(`/${locale}/programs/${id}`)
        await page.locator('details').evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)))
        await expectNothingCut(page)
      }
  })
}

test('the newest rules are open and earlier years can be opened', async ({ page }) => {
  await page.goto(`/zh/programs/${MED}`)
  const apply = page.locator('#apply')
  await expect(apply.getByRole('heading', { name: '116 學年度（2027 年入學）' })).toBeVisible()
  await expect(apply).toContainText('國英數A自 ×10')
  await expect(apply).not.toContainText('學測科目組合 ×10', { useInnerText: true })
  await expect(apply).toContainText('2027/5/15、2027/5/22（民國 116 年）')
  await expect(apply.getByText('國文 前標')).toBeHidden()
  await apply.getByText('115 學年度（2026 年入學）').click()
  await expect(apply.getByText('國文 前標')).toBeVisible()
  await expect(page.locator('#sieve')).toContainText('往年的結果')
})

test('each block has one source line with a link per year', async ({ page }) => {
  await page.goto(`/zh/programs/${MED}`)
  const line = page.locator('#sieve p', { hasText: '來源：' })
  await expect(line).toHaveCount(1)
  await expect(line).toHaveText('來源：大學甄選入學委員會（113／114／115 學年度公告） · 抓取日期：2026-12-15')
  await expect(line.getByRole('link', { name: '114' })).toHaveAttribute('href', 'https://www.cac.edu.tw/test/sieve-2025.png')
  await expect(page.locator('a[href="https://www.cac.edu.tw/"]')).toHaveCount(0)
})

test('a split department points at its other pages', async ({ page }) => {
  await page.goto(`/zh/programs/${MED}`)
  await expect(page.locator('#distribution')).toContainText('分發入學分數在「醫學系(自費)」')
  await expect(page.locator('#siblings').getByRole('link', { name: '醫學系(自費)' })).toBeVisible()
  await page.locator('#distribution').getByRole('link', { name: '醫學系(自費)' }).click()
  await expect(page).toHaveURL(new RegExp(`/zh/programs/${MED_PAID}$`))
  // Next keeps the previous page in the document, hidden.
  await expect(page.locator('#apply:visible')).toContainText('個人申請標準在「醫學系」')
  await expect(page.locator('#distribution:visible')).toContainText('滿分 240')
  // ... so a term link must find the glossary of the page on screen, not the hidden one.
  await page.locator('#distribution:visible').getByRole('link', { name: '滿分 240' }).first().click()
  await expect(page.locator('#term-weighted:visible')).toBeInViewport()
})

test('skills-test scores are not called levels', async ({ page }) => {
  await page.goto(`/zh/programs/${MUSIC}`)
  await expect(page.locator('#sieve')).toContainText('最低分數 84.36')
  await expect(page.locator('#sieve')).not.toContainText('最低級分')
})

test('a name missing from the newest data is labelled', async ({ page }) => {
  await page.goto(`/zh/programs/${OLD}`)
  await expect(page.getByTestId('outdated-name')).toContainText('這個名稱只出現在 2024、2025 年的資料，可能已改名、分組或停招。')
  for (const id of [MED, MED_PAID, MUSIC]) {
    await page.goto(`/zh/programs/${id}`)
    await expect(page.getByTestId('outdated-name')).toHaveCount(0)
  }
})

test('a term opens the glossary at its entry', async ({ page }) => {
  await page.goto(`/en/programs/${MED}`)
  const entry = page.locator('#term-check')
  await expect(entry).toBeHidden()
  const label = page.locator('#apply').getByRole('link', { name: 'Minimum GSAT standards' }).first()
  await label.click()
  await expect(entry).toBeInViewport()
  // the same link works again after the reader closed the glossary
  await page.locator('#glossary > summary').click()
  await expect(entry).toBeHidden()
  await label.click()
  await expect(entry).toBeInViewport()
})

test('English page: school, field, vocabulary, dates and money', async ({ page }) => {
  await page.goto(`/en/programs/${MED}`)
  const main = page.locator('main')
  await expect(main).toContainText('Chung Yuan Christian University')
  await expect(main).toContainText('Field of study: ')
  await expect(page.locator('#apply')).toContainText('Chinese (國文): top (頂標), Social Studies (社會): top')
  await expect(page.locator('#apply')).toContainText('15 May 2027, 22 May 2027')
  await expect(page.locator('#apply')).toContainText('NT$1,500')
  await expect(page.locator('#sieve')).toContainText('College Admissions Committee (CAC')
})
