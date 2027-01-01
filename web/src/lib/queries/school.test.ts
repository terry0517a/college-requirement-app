// @vitest-environment node
import { sql } from '@/db/client'
import { getSchool, listSchoolIdsForPrerender, parseId } from './school'

test('parseId', () => {
  expect(parseId('1')).toBe(1)
  expect(parseId('abc')).toBeNull()
  expect(parseId('0')).toBeNull()
  expect(parseId('01')).toBeNull()
  expect(parseId('99999999999')).toBeNull()
  expect(parseId('2147483648')).toBeNull()
})
test('hidden or missing schools are null', async () => {
  expect(await getSchool(3)).toBeNull()
  expect(await getSchool(999999)).toBeNull()
})
test('TW school lists programs with data flags', async () => {
  const s = (await getSchool(1))!
  const by = Object.fromEntries(s.programs.map((p) => [p.nameZh, p]))
  expect(by['資訊工程學系']).toMatchObject({ hasApply: true, hasSieve: true, hasDistribution: true, field: { code: 'cs' } })
  expect(by['歷史學系']).toMatchObject({ hasApply: true, hasSieve: false, hasDistribution: false })
  expect(s.us).toBeNull()
  expect(s.costs).toEqual([])
})
test('US school: three latest years, costs, stat', async () => {
  const s = (await getSchool(10))!
  expect(s.us!.years.map((y) => y.year)).toEqual([2024, 2023, 2022])
  expect(s.us!.years[0]).toMatchObject({ admissionRate: 0.0361, sat: { total: { p25: 1510, p75: 1580 } } })
  expect(s.costs[0]).toMatchObject({ year: 2024, outOfState: 68544 })
  expect(s.stat).toMatchObject({ studentSize: 7554 })
  expect(s.programs[0].code).toBe('all')
})
test('school without scores has null sat/act', async () => {
  const s = (await getSchool(11))!
  expect(s.us!.years.every((y) => y.sat === null && y.act === null)).toBe(true)
})
test('strengths are paper counts per field, without a site ranking', async () => {
  const ntu = (await getSchool(1))!
  expect(ntu.strengths.fields.slice(0, 2)).toEqual([
    { name: 'Medicine', works: 800 },
    { name: 'Computer Science', works: 200 },
  ])
})
test('empty strengths say whether OpenAlex was already checked', async () => {
  expect((await getSchool(11))!.strengths).toMatchObject({ fields: [], checked: false })
  await sql`update institution set openalex_checked_at = now() where id = 11`
  try {
    expect((await getSchool(11))!.strengths).toMatchObject({ fields: [], checked: true })
  } finally {
    await sql`update institution set openalex_checked_at = null where id = 11`
  }
})
test('prerender ids: visible schools only, at least one', async () => {
  const ids = await listSchoolIdsForPrerender(5)
  expect(ids).toHaveLength(5)
  expect(ids).not.toContain(3)
  expect(ids.slice(0, 2)).toEqual([1, 10])
})
test('prerender ids: no fallback id when asked', async () => {
  expect((await listSchoolIdsForPrerender(5, false)).length).toBeGreaterThan(0)
  expect(await listSchoolIdsForPrerender(0, false)).toEqual([])
  expect(await listSchoolIdsForPrerender(0)).toEqual([1])
})
test('TW programs are ordered by field, then name', async () => {
  const s = (await getSchool(1))!
  // field.sort: cs 1, health 12, humanities 15
  expect(s.programs.map((p) => p.nameZh)).toEqual(['資訊工程學系', '醫學系', '歷史學系'])
})
test('newest placement score and its year come with each program', async () => {
  const by = Object.fromEntries((await getSchool(1))!.programs.map((p) => [p.nameZh, p]))
  expect(by['資訊工程學系'].distribution).toEqual({ year: 2026, minScore: 62.75 })
  expect(by['歷史學系'].distribution).toBeNull()
})

test('TW school: city, fees per year and the marks of the other routes, each with its source', async () => {
  const s = (await getSchool(1))!
  expect(s.institution).toMatchObject({ city: '臺北市', placeSource: { name: '教育部' } })
  expect(s.twTuition.map((y) => [y.year, y.fees])).toEqual([
    [2025, [{ college: '文法學院', amount: 24580 }, { college: '醫學系', amount: 38620 }]],
    [2024, [{ college: '文法學院', amount: 24000 }]],
  ])
  expect(s.sources.filter((x) => x.name === '教育部').map((x) => x.block)).toEqual(['place', 'cost'])
  expect(s.programs.find((p) => p.id === 103)).toMatchObject({ hasStar: true, hasTech: false, tech: null })
  const c = (await getSchool(2))!
  expect(c.programs.find((p) => p.id === 202)).toMatchObject({ hasTech: true, tech: { year: 2026, minScore: 80 }, oldOnly: false })
  expect(c.twSources.map((x) => x.name)).toEqual(['大學考試入學分發委員會', '技專校院招生委員會聯合會'])
  expect(c.twTuition).toEqual([])
})

describe('programs with only old data', () => {
  const ids = [7001, 7002, 7003, 7004, 7005]
  const clean = async () => {
    await sql`delete from admission_stat where program_id = any(${ids})`
    await sql`delete from admission_requirement where program_id = any(${ids})`
    await sql`delete from program where id = any(${ids})`
  }
  beforeAll(async () => {
    await clean()
    await sql`insert into program (id, institution_id, name_zh, field_code, source_id, source_url, fetched_at)
      select x.id, 2, x.name, x.field, 2, 'https://www.uac.edu.tw/', now()
      from (values (7001, '新學系', 'cs'), (7002, '舊學系', 'cs'), (7003, '只有分發學系', 'cs'),
                   (7004, '舊分發學系', 'cs'), (7005, '無領域學系', null)) as x(id, name, field)`
    await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
      select x.id, x.year, 'tw_apply', 'tw_gsat', '{}'::jsonb, 3, 'https://www.cac.edu.tw/', now()
      from (values (7001, 2027), (7001, 2024), (7002, 2024), (7005, 2027)) as x(id, year)`
    await sql`insert into admission_stat (program_id, year, pathway, min_score, subjects, source_id, source_url, fetched_at)
      select x.id, x.year, 'tw_distribution', x.score, '[]'::jsonb, 2, 'https://www.uac.edu.tw/', now()
      from (values (7003, 2026, 50.5), (7004, 2025, 40.0)) as x(id, year, score)`
  })
  afterAll(clean)

  test('each admission route is compared with its own newest year', async () => {
    const s = (await getSchool(2))!
    const old = Object.fromEntries(s.programs.map((p) => [p.nameZh, p.oldOnly]))
    expect(old).toEqual({
      新學系: false,
      舊學系: true,
      只有分發學系: false, // 2026 is the newest placement year, though applications already have 2027
      舊分發學系: true,
      無領域學系: false,
      建築學系: false, // no data at all is not "old data"
      工業管理系: false,
    })
  })
  test('programs without a field come last', async () => {
    expect((await getSchool(2))!.programs.at(-1)!.nameZh).toBe('無領域學系')
  })
})
