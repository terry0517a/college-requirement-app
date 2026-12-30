import { describe, expect, test } from 'vitest'
import { emptyProfile, type GsatSubject, type Profile } from '@/lib/profile/schema'
import { buildRows, groupRows, matchesText, sortRows, type ResultRow } from './results'
import type { FitData, FitInstitution, FitProgram, Prov } from './types'

const prov: Prov = { name: 'test', url: 'https://example.test', fetchedAt: '2026-01-01' }
const inst = (o: Partial<FitInstitution>): FitInstitution => ({
  id: 1, country: 'US', nameZh: null, nameEn: null, region: null, tuition: null, strengthFields: [], sat: null, ...o,
})
const prog = (id: number, instId: number, field: string | null, code: string | null): FitProgram => ({
  id, instId, nameZh: null, nameEn: null, field, code, tw: null,
})
const sat = (p25: number, p75: number) => ({ p25, p75, years: [2024], source: prov })
const profile = (fields: string[]): Profile => ({
  ...emptyProfile(),
  fields,
  grades: { system: 'us', gpa: null, sat: { rw: 700, math: 700 }, act: null },
})

const data: FitData = {
  institutions: [
    inst({ id: 1, nameEn: 'Alpha', sat: sat(1300, 1500) }),
    inst({ id: 2, nameEn: 'Beta', sat: sat(1100, 1300) }),
    inst({ id: 3, nameEn: 'NoRange', sat: null }),
  ],
  programs: [
    prog(10, 1, null, 'all'),
    prog(11, 1, 'cs', 'cs1'),
    prog(20, 2, null, 'all'),
    prog(21, 2, 'bio', 'bio1'),
    prog(30, 3, null, 'all'),
    prog(99, 404, null, 'all'),
  ],
}

const ids = (rows: ResultRow[]) => rows.map((r) => r.program.id)
const build = (p: Profile, d: FitData[], field: string | null = null) => groupRows(buildRows(p, d, field), [])

describe('US rows', () => {
  test('no interests: only whole-school US rows', () => {
    expect(ids(buildRows(profile([]), [data])).sort()).toEqual([10, 20, 30])
  })
  test('interest cs: only that field', () => {
    expect(ids(buildRows(profile(['cs']), [data]))).toEqual([11])
  })
  test('a chosen field narrows the list, whatever the interests are', () => {
    expect(ids(buildRows(profile(['cs', 'bio']), [data], 'bio'))).toEqual([21])
    expect(ids(buildRows(profile([]), [data], 'bio'))).toEqual([21])
  })
  test('tiers and 資料不足 are separate groups', () => {
    const g = build(profile([]), [data])
    expect(ids(g.tiers.insufficient)).toEqual([30])
    expect(ids(g.tiers.match)).toEqual([10])
    expect(ids(g.tiers.safety)).toEqual([20])
  })
  test('program with missing institution is skipped', () => {
    expect(ids(buildRows(profile([]), [data]))).not.toContain(99)
  })
})

const step = (year: number, min: number) => ({ sieve: { year, steps: [{ label: 'x', subjects: ['英文'], min }], source: prov }, thresholds: null })
const twProg = (id: number, nameZh: string, year: number, min: number, instId = 5): FitProgram => ({
  id, instId, nameZh, nameEn: null, field: 'cs', code: null, tw: step(year, min),
})
const twProfile = (gsat: Partial<Record<GsatSubject, number>>): Profile => ({
  ...emptyProfile(), grades: { system: 'tw_gsat', gsat, listening: null },
})
const twData: FitData = {
  institutions: [
    inst({ id: 5, country: 'TW', nameZh: '國立臺灣大學', nameEn: 'National Taiwan University' }),
    inst({ id: 6, country: 'TW', nameZh: '乙大學', nameEn: null }),
  ],
  programs: [
    twProg(1, '甲系', 2026, 2), twProg(2, '乙系', 2026, 9), twProg(3, '丙系', 2026, 9, 6),
    twProg(4, '丁系', 2026, 12), twProg(5, '戊系', 2026, 13), twProg(6, '己系', 2026, 15), twProg(7, '庚系', 2026, 14),
    twProg(8, '希望組甲組', 2026, 5), twProg(9, '戲劇學系(女)', 2026, 5), twProg(10, '改名前的系', 2025, 5),
    twProg(11, '希望組舊組', 2024, 5), { ...twProg(12, '醫學系(公費生)', 2026, 5), tw: null },
  ],
}

describe('Taiwan groups', () => {
  const rows = buildRows(twProfile({ 英文: 13 }), [twData])
  test('special-qualification and old-year programmes leave the tiers', () => {
    const g = groupRows(rows, [])
    expect(ids(g.special).sort((a, b) => a - b)).toEqual([8, 9, 12])
    expect(ids(g.old).sort()).toEqual([10, 11])
    expect(g.old.find((r) => r.program.id === 10)!.oldYear).toBe(2025)
    expect(ids(g.tiers.insufficient)).toEqual([])
    const inTiers = Object.values(g.tiers).flat().map((r) => r.program.id).sort()
    expect(inTiers).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
  test('a student who qualifies brings in only that kind; old years stay out', () => {
    const g = groupRows(rows, ['disadvantaged'])
    expect(ids(g.tiers.safety)).toContain(8)
    expect(ids(g.tiers.safety)).not.toContain(9)
    expect(ids(g.special).sort((a, b) => a - b)).toEqual([9, 12])
    expect(ids(g.old).sort()).toEqual([10, 11])
  })
  test('every tier starts with the programme closest to the cut-off', () => {
    const g = groupRows(rows, [])
    expect(ids(sortRows(g.tiers.safety, 'closest', 'zh'))).toEqual([3, 2, 1])
    expect(ids(sortRows(g.tiers.match, 'closest', 'zh'))).toEqual([5, 4])
    expect(ids(sortRows(g.tiers.reach, 'closest', 'zh'))).toEqual([7, 6])
  })
  test('programmes that cannot be compared come after those that can', () => {
    const special = sortRows(groupRows(rows, []).special, 'closest', 'zh')
    expect(ids(special).at(-1)).toBe(12)
  })
  test('sorting by school groups a school together', () => {
    expect(ids(sortRows(groupRows(rows, []).tiers.safety, 'school', 'zh'))).toEqual([3, 2, 1])
  })
  test('text filter: school or programme, 台 = 臺, any case, spaces mean and', () => {
    const find = (q: string) => ids(rows.filter((r) => matchesText(r, q)))
    expect(find('台灣大學')).toContain(1)
    expect(find('台灣大學')).not.toContain(3)
    expect(find('taiwan UNIV')).toContain(1)
    expect(find('臺灣 丁系')).toEqual([4])
    expect(find('  ')).toHaveLength(rows.length)
  })
})
