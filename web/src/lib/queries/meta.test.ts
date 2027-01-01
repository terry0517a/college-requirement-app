// @vitest-environment node
import { sql } from '@/db/client'
import { getCoverage, latestFetchBySource, listFields, listSitemapPrograms, listSitemapSchools, listSources } from './meta'

test('listFields returns the 19 fields in sort order', async () => {
  const fields = await listFields()
  expect(fields).toHaveLength(19)
  expect(fields[0]).toMatchObject({ code: 'cs', sort: 1 })
  expect(fields.map((f) => f.sort)).toEqual([...fields.map((f) => f.sort)].sort((a, b) => a - b))
})

test('listSources includes scorecard', async () => {
  const sources = await listSources()
  expect(sources.map((s) => s.code)).toContain('scorecard')
  expect(sources.find((s) => s.code === 'scorecard')).toMatchObject({
    url: 'https://collegescorecard.ed.gov/',
  })
})

test('sitemap programmes: every Taiwanese one, also those with only placement data', async () => {
  // 102 has placement (tw_distribution) rows and nothing from CAC.
  const rows = await listSitemapPrograms(20000)
  const ids = rows.map((r) => r.id)
  expect(ids).toEqual(expect.arrayContaining([101, 102, 103, 201]))
  // US rows are fields of study that repeat the school page.
  expect(ids).not.toContain(1002)
  expect(new Set(ids).size).toBe(ids.length)
  expect(rows.find((r) => r.id === 102)?.lastModified).toBe('2026-10-30T03:00:00.000Z')
  expect(await listSitemapPrograms(2)).toHaveLength(2)
})

test('sitemap lastModified is the newest fetch date of anything on the page', async () => {
  await sql`update admission_stat set fetched_at = '2026-12-16 05:00:00+00' where program_id = 102 and year = 2026`
  try {
    expect((await listSitemapPrograms(20000)).find((r) => r.id === 102)?.lastModified).toBe('2026-12-16T05:00:00.000Z')
    expect((await listSitemapSchools(5000)).find((r) => r.id === 1)?.lastModified).toBe('2026-12-16T05:00:00.000Z')
  } finally {
    await sql`update admission_stat set fetched_at = '2026-10-30 03:00:00+00' where program_id = 102 and year = 2026`
  }
})

test('sitemap schools: only those that have a page', async () => {
  const ids = (await listSitemapSchools(5000)).map((r) => r.id)
  expect(ids).toEqual(expect.arrayContaining([1, 2, 10, 11]))
  expect(ids).not.toContain(3)
  expect(ids).not.toContain(12)
})

test('coverage: years per route and how many schools have a page', async () => {
  const c = await getCoverage()
  expect(c.years).toEqual({
    twStandards: [2024, 2025, 2026],
    twScreening: [2024, 2025, 2026],
    twPlacement: [2023, 2024, 2025, 2026],
    twStar: [2026],
    twTech: [2025, 2026],
    twTuition: [2024, 2025],
    usAdmission: [2022, 2023, 2024],
    usTuition: [2022, 2023, 2024],
  })
  expect(c.schools).toEqual({ tw: 27, us: 2 })
  expect(c.twPrograms).toBe(30)
})

test('newest fetch date per source', async () => {
  const d = await latestFetchBySource()
  expect(d.scorecard).toBe('2026-10-30T03:00:00.000Z')
  expect(Object.keys(d).sort()).toEqual(['cac', 'hipo', 'jctv', 'moe', 'openalex', 'scorecard', 'uac'])
})
