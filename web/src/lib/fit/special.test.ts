import { describe, expect, test } from 'vitest'
import { SPECIAL_GROUPS } from './data/special-groups'
import { latestSieveYear, oldYearOf, specialOf } from './special'
import type { FitProgram, Prov } from './types'

const source: Prov = { name: 't', url: 'https://example.test', fetchedAt: '2026-01-01' }
const prog = (sieve: number | null, thresholds: number | null): FitProgram => ({
  id: 1, instId: 1, nameZh: null, nameEn: null, field: null, code: null,
  tw: {
    sieve: sieve === null ? null : { year: sieve, steps: [], source },
    thresholds: thresholds === null ? null : { year: thresholds, values: {}, source },
  },
})

describe('specialOf', () => {
  test.each([
    ['希望組庚組(生農)', 'disadvantaged', 'required'],
    ['醫學系(展翅A組)', 'disadvantaged', 'required'],
    ['屯蒙-電機資訊組', 'disadvantaged', 'required'],
    ['西灣南星A組(文)', 'disadvantaged', 'required'],
    ['教育學系(芝山組)', 'disadvantaged', 'required'],
    ['成星招生己組(醫學系公費)', 'disadvantaged', 'required'],
    ['旭日招生乙組(科管)', 'disadvantaged', 'priority'],
    ['柳川招生組', 'disadvantaged', 'priority'],
    ['醫學系(公費生)', 'publicFunded', 'required'],
    ['法律學系(青年儲蓄帳戶組)', 'youthSavings', 'required'],
    ['金融科技應用學系(青年儲蓄帳戶組.桃園校區)', 'youthSavings', 'required'],
    ['戲劇學系(男)', 'male', 'required'],
    ['戲劇學系（女）', 'female', 'required'],
  ])('%s is %s / %s', (name, kind, rule) => {
    expect(specialOf(name)).toEqual({ kind, rule })
  })
  test.each([
    '資訊工程學系(APCS組)', '資訊工程學系(資安組)', '全校不分系學士學位學程', '紫荊不分系學士學位學程',
    '紫荊科際整合學士學位學程', '醫學系(自費)', '特殊教育學系', '原住民族樂舞與藝術學士學位學程', '中國文學系',
  ])('%s is an ordinary programme', (name) => {
    expect(specialOf(name)).toBeNull()
  })
  test('no name is not special', () => expect(specialOf(null)).toBeNull())
  test('every entry names the page it was checked on, except the one scheme without a page', () => {
    expect(SPECIAL_GROUPS.filter((g) => g.page === null).map((g) => g.text)).toEqual(['新火招生'])
    for (const g of SPECIAL_GROUPS) if (g.page) expect(g.page).toMatch(/^\d{6}$/)
  })
})

describe('old-year programmes', () => {
  test('latestSieveYear ignores years that only have standards', () => {
    expect(latestSieveYear({ institutions: [], programs: [prog(2025, 2027), prog(2026, 2026), prog(null, 2027)] })).toBe(2026)
    expect(latestSieveYear({ institutions: [], programs: [prog(null, 2027)] })).toBeNull()
  })
  test('screening year decides, standards only when there is no screening', () => {
    expect(oldYearOf(prog(2025, 2025), 2026)).toBe(2025)
    expect(oldYearOf(prog(2025, 2027), 2026)).toBe(2025)
    expect(oldYearOf(prog(null, 2024), 2026)).toBe(2024)
    expect(oldYearOf(prog(2026, 2026), 2026)).toBeNull()
    expect(oldYearOf(prog(null, 2027), 2026)).toBeNull()
    expect(oldYearOf(prog(2024, 2024), null)).toBeNull()
    expect(oldYearOf({ ...prog(null, null), tw: null }, 2026)).toBeNull()
    const tech = (year: number) => ({ ...prog(null, null), tw: { sieve: null, thresholds: null, tech: { year, weights: {}, min: 50, source: { name: '', url: '', fetchedAt: '' } } } })
    expect(oldYearOf(tech(2025), 2026)).toBe(2025)
    expect(oldYearOf(tech(2026), 2026)).toBeNull()
  })
})
