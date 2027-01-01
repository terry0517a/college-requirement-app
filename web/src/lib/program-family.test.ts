import { baseName, familyOf, outdatedYears } from './program-family'

test('baseName drops brackets and lettered groups', () => {
  for (const n of ['醫學系', '醫學系(自費)', '醫學系（公費）', '醫學系(公費生)', '醫學系A組', '醫學系乙組', '醫學系(A組)(臺北校區)'])
    expect(baseName(n), n).toBe('醫學系')
  expect(baseName('資訊工程學系APCS組')).toBe('資訊工程學系')
  expect(baseName('工商管理學系企業管理組A組')).toBe('工商管理學系企業管理組')
  expect(baseName('法律學系法學組')).toBe('法律學系法學組')
  expect(baseName('台灣文學系')).toBe('臺灣文學系')
  expect(baseName('(新)學系')).toBe('')
  expect(baseName(null)).toBe('')
})

const row = (id: number, nameZh: string, apply: number[], sieve: number[], distribution: number[], tech: number[] = [], star: number[] = []) => ({
  id, nameZh, nameEn: null, apply, sieve, distribution, tech, star,
})

test('familyOf lists the other programmes with the same base name', () => {
  const rows = [
    row(1, '醫學系', [2027], [2026], []),
    row(2, '醫學系(自費)', [], [], [2026]),
    row(3, '牙醫學系', [2027], [2026], [2026]),
    row(4, '獸醫學系', [2027], [], []),
  ]
  expect(familyOf(1, rows)).toEqual([{ id: 2, nameZh: '醫學系(自費)', nameEn: null, apply: false, sieve: false, distribution: true, tech: false, star: false }])
  expect(familyOf(3, rows)).toEqual([])
  expect(familyOf(99, rows)).toEqual([])
})

test('outdatedYears: only when no block reaches the newest year the school has for it', () => {
  const rows = [
    row(1, '新名稱學系', [2027, 2026], [2026], [2026]),
    row(2, '舊名稱學系', [2025, 2024], [2025, 2024], [2025]),
    row(3, '只有分發學系', [], [], [2026]),
    row(4, '音樂學系(鋼琴)', [2026], [2026], []),
    row(5, '沒有資料學系', [], [], []),
    row(6, '只有繁星學系', [], [], [], [], [2026]),
    row(7, '舊繁星學系', [2025], [], [], [], [2025]),
  ]
  expect(outdatedYears(1, rows)).toBeNull()
  expect(outdatedYears(2, rows)).toEqual([2024, 2025])
  // placement scores of 2026 are the newest there are, although 2027 rules exist
  expect(outdatedYears(3, rows)).toBeNull()
  expect(outdatedYears(4, rows)).toBeNull()
  expect(outdatedYears(5, rows)).toBeNull()
  expect(outdatedYears(6, rows)).toBeNull()
  expect(outdatedYears(7, rows)).toEqual([2025])
})
