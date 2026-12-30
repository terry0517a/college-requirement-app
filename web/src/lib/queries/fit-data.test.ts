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
    expect(fit.reasons.map((r) => r.key)).toContain('unknownSubject')
  })
})
