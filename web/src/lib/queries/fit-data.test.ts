// @vitest-environment node
import { sql } from '@/db/client'
import { computeFit } from '@/lib/fit/compute'
import { emptyProfile, type Profile } from '@/lib/profile/schema'
import { getFitData } from './fit-data'

test('TW: program 101 has latest sieve (2026) and thresholds as numbers', async () => {
  const d = await getFitData('TW')
  const p = d.programs.find((x) => x.id === 101)!
  expect(p.tw!.sieve).toMatchObject({
    year: 2026,
    steps: [
      { label: expect.any(String), subjects: ['英文', '自然'], min: 26 },
      { label: expect.any(String), subjects: ['數學A'], min: 15 },
    ],
  })
  expect(p.tw!.sieve!.source).toMatchObject({ name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/apply115/pict/001.png' })
  expect(p.tw!.sieve!.source.fetchedAt).toBe('2026-10-30T03:00:00.000Z')
  expect(p.tw!.thresholds).toMatchObject({ year: 2026, values: { 英文: '頂標', 數學A: '頂標', 自然: '頂標' } })
  expect(Object.values(p.tw!.thresholds!.values)).not.toContain(null)
  expect(p.field).toBe('cs')
  expect(() => JSON.stringify(d)).not.toThrow()
})

test('TW: thresholds without sieve; program without CAC data has tw null', async () => {
  const d = await getFitData('TW')
  const h = d.programs.find((x) => x.id === 103)!
  expect(h.tw!.sieve).toBeNull()
  expect(h.tw!.thresholds).toMatchObject({ year: 2026, values: { 國文: '均標', 英文: '均標', 社會: '均標' } })
  expect(Object.keys(h.tw!.thresholds!.values)).toHaveLength(3)
  expect(d.programs.find((x) => x.id === 201)!.tw).toBeNull()
  expect(d.programs.find((x) => x.id === 102)!.tw).toBeNull()
})

test('TW: institution 3 (no programs) is excluded; NTU strengthFields', async () => {
  const d = await getFitData('TW')
  expect(d.institutions.find((i) => i.id === 3)).toBeUndefined()
  expect(d.institutions.every((i) => i.country === 'TW')).toBe(true)
  expect(d.programs.every((p) => d.institutions.some((i) => i.id === p.instId))).toBe(true)
  const ntu = d.institutions.find((i) => i.id === 1)!
  expect(ntu.strengthFields).toHaveLength(3)
  expect(ntu.strengthFields[0]).toBe('Medicine')
  expect(ntu.sat).toBeNull()
  expect(ntu.tuition).toBeNull()
})

test('US: Stanford sat averages three years', async () => {
  const s = (await getFitData('US')).institutions.find((i) => i.id === 10)!
  expect(s.sat!.p25).toBeCloseTo(1500)
  expect(s.sat!.p75).toBeCloseTo(1573.33, 1)
  expect(s.sat!.years).toEqual([2024, 2023, 2022])
  expect(s.sat!.source.name).toBe('College Scorecard (U.S. Department of Education)')
  expect(s.tuition).toMatchObject({ year: 2024, local: 68544, outOfState: 68544, currency: 'USD' })
  expect(s.region).toBe('CA')
  expect(s.strengthFields[0]).toBe('Computer Science')
})

test('US: test-optional school has sat null; programs include all and CIP', async () => {
  const d = await getFitData('US')
  const t = d.institutions.find((i) => i.id === 11)!
  expect(t.sat).toBeNull()
  expect(t.tuition).toMatchObject({ year: 2024, local: 12000, outOfState: 30000 })
  expect(d.institutions.find((i) => i.id === 12)).toBeUndefined()
  const ps = d.programs.filter((p) => p.instId === 10)
  expect(ps.map((p) => p.code).sort()).toEqual(['11', '14', 'all'])
  expect(ps.every((p) => p.tw === null)).toBe(true)
  expect(ps.find((p) => p.code === '11')).toMatchObject({ id: 1002, field: 'cs', nameEn: 'Computer and Information Sciences' })
})

describe('a standard set on several subjects taken together', () => {
  beforeAll(async () => {
    await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at) values
      (201, 2027, 'tw_apply', 'tw_gsat',
       '{"thresholds":{"英文":"均標","國文":null},"multipliers":{"英文":"3"},"combos":[{"label":"國文+英文","threshold":"前標"},{"label":"數學A+自然","multiplier":"5"}]}',
       3, 'https://www.cac.edu.tw/apply116/system/x/html/116_099012.htm', '2026-12-01 03:00:00+00')`
  })
  afterAll(async () => {
    await sql`delete from admission_requirement where program_id = 201 and year = 2027`
  })

  test('is passed on with the single-subject standards; a combination with only a multiplier is not a standard', async () => {
    const p = (await getFitData('TW')).programs.find((x) => x.id === 201)!
    expect(p.tw!.thresholds).toMatchObject({ year: 2027, values: { 英文: '均標', '國文+英文': '前標' } })
    expect(Object.keys(p.tw!.thresholds!.values)).toHaveLength(2)
  })

  test('the fit does not grade a programme whose standard it cannot check', async () => {
    const d = await getFitData('TW')
    const p = d.programs.find((x) => x.id === 201)!
    const inst = d.institutions.find((i) => i.id === p.instId)!
    const profile: Profile = {
      ...emptyProfile(),
      grades: { system: 'tw_gsat', gsat: { 國文: 15, 英文: 15, 數學A: 15, 數學B: 15, 社會: 15, 自然: 15 }, listening: 'A' },
    }
    const fit = computeFit(profile, p, inst)
    expect(fit.tier).toBe('insufficient')
    expect(fit.reasons.map((r) => r.key)).toContain('otherScreen')
  })
})

describe('a first-stage screen on an APCS level or a skills test', () => {
  beforeAll(async () => {
    // Last year's results name English only; this year's rules also screen on APCS.
    await sql`insert into admission_stat (program_id, year, pathway, subjects, sieve, source_id, source_url, fetched_at) values
      (201, 2026, 'tw_apply', '[]', '[{"order":1,"label":"英文8","subjects":["英文"],"min_score":"8"}]',
       3, 'https://www.cac.edu.tw/apply115/pict/099.png', '2026-12-01 03:00:00+00')`
    await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at) values
      (201, 2027, 'tw_apply', 'tw_gsat',
       '{"thresholds":{"英文":"均標"},"multipliers":{"英文":"3"},"extra":{"APCS 程式設計觀念":"3級，倍率 3","APCS 程式設計實作":"倍率 2","術科主修檢定":"均標","術科主修倍率":"--","APCS識讀":"","APCS實作":"?","主修樂器":"鋼琴","":"x"}}',
       3, 'https://www.cac.edu.tw/apply116/system/x/html/116_099022.htm', '2026-12-01 03:00:00+00')`
  })
  afterAll(async () => {
    await sql`delete from admission_requirement where program_id = 201 and year = 2027`
    await sql`delete from admission_stat where program_id = 201 and year = 2026 and pathway = 'tw_apply'`
  })

  test('is passed on with the standards, once per kind', async () => {
    const p = (await getFitData('TW')).programs.find((x) => x.id === 201)!
    expect(Object.keys(p.tw!.thresholds!.values).sort()).toEqual(['APCS', '英文', '術科'].sort())
    expect(p.tw!.thresholds!.values.英文).toBe('均標')
  })

  test('the fit names it instead of grading the programme on its other subjects', async () => {
    const d = await getFitData('TW')
    const p = d.programs.find((x) => x.id === 201)!
    const profile: Profile = {
      ...emptyProfile(),
      grades: { system: 'tw_gsat', gsat: { 國文: 15, 英文: 15, 數學A: 15, 數學B: 15, 社會: 15, 自然: 15 }, listening: 'A' },
    }
    const fit = computeFit(profile, p, d.institutions.find((i) => i.id === p.instId)!)
    expect(fit.tier).toBe('insufficient')
    // The first thing that cannot be checked is named, as for any other standard.
    const named = fit.reasons.filter((r) => r.key === 'otherScreen').map((r) => String(r.params.subject))
    expect(named).toHaveLength(1)
    expect(['APCS', '術科']).toContain(named[0])
  })
})

test('TW: a technical university programme carries its newest minimum and weights', async () => {
  const p = (await getFitData('TW')).programs.find((x) => x.id === 202)!
  expect(p.tw).toMatchObject({ sieve: null, thresholds: null, tech: { year: 2026, min: 80, weights: { 英文: 1, 數學A: 1 }, source: { name: '技專校院招生委員會聯合會' } } })
})

test('US: a school without an SAT range gets one from its ACT range; an SAT range is never replaced', async () => {
  const act = (p25: number, p75: number) => ({ act: { composite: { p25, p75 } } })
  try {
    for (const [year, a] of [[2024, act(25, 32)], [2023, act(25, 30)]] as const)
      await sql`insert into admission_requirement (program_id, year, pathway, system_code, requirement, source_id, source_url, fetched_at)
        values (1101, ${year}, 'us_freshman', 'us_sat', ${JSON.stringify(a)}::jsonb, 4, 'https://collegescorecard.ed.gov/school/?900001', now())`
    const d = await getFitData('US')
    expect(d.institutions.find((i) => i.id === 11)!.sat).toMatchObject({ p25: 1210, p75: 1400, years: [2024, 2023], act: { p25: 25, p75: 31 } })
    expect(d.institutions.find((i) => i.id === 10)!.sat!.act).toBeUndefined()
  } finally {
    await sql`delete from admission_requirement where program_id = 1101`
  }
})

test('TW: a screening step on a skills test names the test instead of an unreadable step', async () => {
  const before = await sql`select sieve from admission_stat where program_id = 101 and year = 2026 and pathway = 'tw_apply'`
  const steps = [{ order: 1, label: '國英18', subjects: ['國文', '英文'], min_score: '18' }, { order: 2, label: '(素描+彩繪技法)174', subjects: [], min_score: '174' }]
  try {
    await sql`update admission_stat set sieve = ${JSON.stringify(steps)}::jsonb where program_id = 101 and year = 2026 and pathway = 'tw_apply'`
    const p = (await getFitData('TW')).programs.find((x) => x.id === 101)!
    expect(p.tw!.sieve!.steps.map((s) => s.subjects)).toEqual([['國文', '英文'], ['素描', '彩繪技法']])
  } finally {
    await sql`update admission_stat set sieve = ${JSON.stringify(before[0].sieve)}::jsonb where program_id = 101 and year = 2026 and pathway = 'tw_apply'`
  }
})

test('TW: the codes of the document review and its share come along with their source', async () => {
  const d = await getFitData('TW')
  const p = d.programs.find((x) => x.id === 101)!
  expect(p.tw!.review).toMatchObject({ year: 2026, codes: 'ABCDFJNOPQ', pct: 50, source: { name: '大學甄選入學委員會' } })
  expect(d.programs.find((x) => x.id === 103)!.tw).not.toHaveProperty('review')
})
