// @vitest-environment node
import { afterAll, beforeAll } from 'vitest'
import { sql } from '@/db/client'
import { getProgram, listProgramIdsForPrerender } from './program'

test('TW program: three latest years only, newest first', async () => {
  const p = (await getProgram(101))!
  expect(p.twDistribution.map((d) => d.year)).toEqual([2026, 2025, 2024])
  expect(p.twApply.map((a) => a.year)).toEqual([2026, 2025, 2024])
  expect(p.twApply[0].requirement.stage2?.items?.[0]).toMatchObject({ name: '審查資料', pct: 50 })
  expect(p.twSieve[0].steps[0]).toMatchObject({ order: 1, min_score: expect.any(Number) })
  expect(p.twSieve[0].tiebreak).toBe('同級分超額篩選')
  expect(p.twDistribution[0]).toMatchObject({ minScore: 62.75, admittedCount: 47 })
  expect(p.institution).toMatchObject({ id: 1, country: 'TW', webUrl: 'https://www.ntu.edu.tw/' })
  expect(p.program).toMatchObject({ id: 101, nameZh: '資訊工程學系', field: { code: 'cs' } })
  expect(p.us).toBeNull()
})
test('partial TW data', async () => {
  const h = (await getProgram(103))!
  expect(h.twApply).toHaveLength(1)
  expect(h.twSieve).toEqual([])
  expect(h.twDistribution).toEqual([])
  const a = (await getProgram(201))!
  expect([a.twApply, a.twSieve, a.twDistribution, a.twStar]).toEqual([[], [], [], []])
  expect(a.twTech).toEqual({ rules: [], results: [] })
})
test('star programme and technical university application', async () => {
  const h = (await getProgram(103))!
  expect(h.twStar).toHaveLength(1)
  expect(h.twStar[0]).toMatchObject({ year: 2026, admittedCount: 15, source: { name: '大學甄選入學委員會' }, detail: { quota: 15, counts: 'admitted' } })
  const t = (await getProgram(202))!
  expect(t.twTech.rules[0]).toMatchObject({ year: 2026, requirement: { weights: { 英文: 1, 數學A: 1 } } })
  expect(t.twTech.results.map((r) => [r.year, r.minScore, r.apcs])).toEqual([[2026, 80, { level: 7, score: 62.67 }], [2025, 76.67, null]])
  expect(t.outdatedYears).toBeNull()
})
test('US CIP program uses school-level data', async () => {
  const p = (await getProgram(1002))!
  expect(p.us).toMatchObject({ isSchoolLevel: true, allProgramId: 1001 })
  expect(p.us!.years[0].admissionRate).toBe(0.0361)
  expect(p.us!.sources.length).toBeGreaterThan(0)
  expect(p.twApply).toEqual([])
})
test('US school-level program itself', async () => {
  const p = (await getProgram(1001))!
  expect(p.us).toMatchObject({ isSchoolLevel: true, allProgramId: 1001 })
})
test('missing program is null', async () => {
  expect(await getProgram(999999)).toBeNull()
})
test('prerender ids', async () => {
  const ids = await listProgramIdsForPrerender(2)
  expect(ids.length).toBeGreaterThanOrEqual(1)
  expect(ids.length).toBeLessThanOrEqual(2)
  expect(ids).toContain(101)
})

describe('siblings and discontinued names', () => {
  // 醫學系 (102) has placement scores only; 8101 has application data only.
  beforeAll(async () => {
    await sql`delete from program where id between 8101 and 8103`
    await sql`insert into program (id, institution_id, name_zh, field_code, source_id, source_url, fetched_at) values
      (8101, 1, '醫學系(公費)', 'health', 3, 'https://www.cac.edu.tw/', now()),
      (8102, 1, '舊名學系', 'cs', 3, 'https://www.cac.edu.tw/', now()),
      (8103, 2, '醫學系', 'health', 3, 'https://www.cac.edu.tw/', now())`
    await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at) values
      (8101, 2026, 'tw_apply', 'tw_gsat', '{"cac_code":"1"}', 3, 'https://www.cac.edu.tw/a', now()),
      (8102, 2024, 'tw_apply', 'tw_gsat', '{"cac_code":"2"}', 3, 'https://www.cac.edu.tw/a', now()),
      (8102, 2025, 'tw_apply', 'tw_gsat', '{"cac_code":"2"}', 3, 'https://www.cac.edu.tw/a', now())`
  })
  afterAll(async () => {
    await sql`delete from admission_requirement where program_id between 8101 and 8103`
    await sql`delete from program where id between 8101 and 8103`
  })

  test('siblings come from the same school, with the blocks each one has', async () => {
    expect((await getProgram(102))!.siblings).toEqual([
      { id: 8101, nameZh: '醫學系(公費)', nameEn: null, apply: true, sieve: false, distribution: false, tech: false, star: false },
    ])
    expect((await getProgram(8101))!.siblings).toEqual([
      { id: 102, nameZh: '醫學系', nameEn: null, apply: false, sieve: false, distribution: true, tech: false, star: false },
    ])
    expect((await getProgram(101))!.siblings).toEqual([])
    expect((await getProgram(1002))!.siblings).toEqual([])
  })

  test('outdatedYears names the years of a programme missing from the newest data', async () => {
    expect((await getProgram(8102))!.outdatedYears).toEqual([2024, 2025])
    expect((await getProgram(101))!.outdatedYears).toBeNull()
    expect((await getProgram(201))!.outdatedYears).toBeNull()
  })
})
