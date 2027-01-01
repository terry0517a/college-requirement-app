import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import { reasonText } from './FitReasons'

const sieve = (subjects: string, score: number, min: number) => ({
  key: 'sieveMargin' as const, params: { subjects, score, min, margin: score - min, year: 2026 },
})

test('budget reasons format money per locale', () => {
  const r = { key: 'withinBudget' as const, params: { tuition: 68544, budget: 100000, year: 2024, basis: 'out_of_state' } }
  expect(reasonText(r, zh.fit, 'zh')).toContain('US$68,544')
  expect(reasonText(r, zh.fit, 'zh')).toContain('US$100,000')
  expect(reasonText(r, en.fit, 'en')).toContain('$68,544')
})

test('listening letter grades never say 級分', () => {
  const r = { key: 'belowListening' as const, params: { subject: '英聽', label: 'A', score: 'B', year: 2026 } }
  expect(reasonText(r, zh.fit)).toBe('英聽 B 級，未達檢定 A 級')
  expect(reasonText(r, zh.fit)).not.toContain('級分')
})

test('a screening reason names the subjects, both numbers and the gap, and reads as a sum', () => {
  expect(reasonText(sieve('英文+自然', 25, 26), zh.fit)).toBe('英文＋自然合計：你 25 級分，2026 年最低 26（差 1 級分）')
  expect(reasonText(sieve('國文+英文+數學B+社會', 58, 33), zh.fit)).toBe('國文＋英文＋數學B＋社會合計：你 58 級分，2026 年最低 33（高 25 級分）')
  expect(reasonText(sieve('數學A', 15, 15), zh.fit)).toBe('數學A：你 15 級分，2026 年最低 15（剛好在最低標準）')
})

test('English reasons use English subject names with the Chinese in brackets', () => {
  expect(reasonText(sieve('英文+自然', 25, 26), en.fit, 'en')).toBe('English (英文) + Science (自然), added up: you have 25, the 2026 minimum was 26 (1 short)')
  expect(reasonText(sieve('數學A', 15, 12), en.fit, 'en')).toBe('Math A (數學A): you have 15, the 2026 minimum was 12 (3 above)')
  expect(reasonText(sieve('數學A', 15, 15), en.fit, 'en')).toBe('Math A (數學A): you have 15, the 2026 minimum was 15 (exactly at the cut-off)')
  expect(reasonText({ key: 'missingSubject', params: { subject: '數學B' } }, en.fit, 'en')).toBe('No score entered for Math B (數學B)')
  const conv = { key: 'convertedFromGsat' as const, params: { sat: 1400, percentile: 90, subjects: 3, gsat: '國文 15, 英文 14, 數學A 13' } }
  expect(reasonText(conv, en.fit, 'en')).toContain('Chinese (國文) 15, English (英文) 14, Math A (數學A) 13')
  expect(reasonText(conv, zh.fit, 'zh')).toContain('國文 15、英文 14、數學A 13')
})

test('the either-maths rule is said in plain words in both languages', () => {
  const note = { key: 'eitherMaths' as const, params: { year: 2026 } }
  expect(reasonText(note, zh.fit, 'zh')).toBe('數學A、數學B 都列為檢定時，通過其中一科就可以')
  expect(reasonText(note, en.fit, 'en')).toBe('When both Math A (數學A) and Math B (數學B) are required standards, meeting either one is enough')
  const missing = { key: 'missingEitherMaths' as const, params: { year: 2026 } }
  expect(reasonText(missing, zh.fit, 'zh')).toBe('還沒填 數學A 或 數學B 的成績（通過其中一科的檢定就可以）')
  expect(reasonText(missing, en.fit, 'en')).toBe('No score entered for Math A (數學A) or Math B (數學B); meeting either standard is enough')
})

test('the years of a SAT range read as a list', () => {
  const r = { key: 'satVsRange' as const, params: { sat: 1500, p25: 1500, p75: 1570, years: '2024,2023' } }
  expect(reasonText(r, zh.fit, 'zh')).toContain('（2024、2023）')
  expect(reasonText(r, en.fit, 'en')).toContain('(2024, 2023)')
})

test('a screen the site cannot compare is named in words a visitor knows', () => {
  const on = (subject: string) => ({ key: 'otherScreen' as const, params: { subject, year: 2026 } })
  expect(reasonText(on('APCS'), zh.fit, 'zh')).toBe('第一階段還採計「APCS」，本站無法比較')
  expect(reasonText(on('術科'), zh.fit, 'zh')).toBe('第一階段還採計「術科」，本站無法比較')
  expect(reasonText(on('APCS'), en.fit, 'en')).toBe('The first stage also uses APCS, which this site cannot compare')
  expect(reasonText(on('術科'), en.fit, 'en')).toBe('The first stage also uses a skills test (術科), which this site cannot compare')
})

test('an unknown subject is shown as it is', () => {
  expect(reasonText({ key: 'unknownSubject', params: { subject: 'APCS觀念' } }, en.fit, 'en')).toContain('APCS觀念')
})

test('the technical university reason gives both scores, the gap and the scale', () => {
  const tech = (score: number, min: number) => ({ key: 'techMargin' as const, params: { score, min, year: 2026, margin: Math.round((score - min) * 100) / 100 } })
  expect(reasonText(tech(80, 74.29), zh.fit)).toBe('四技申請：你的學測加權平均 80，2026 年最低 74.29（高 5.71 分，滿分 100）')
  expect(reasonText(tech(70, 74.29), zh.fit)).toBe('四技申請：你的學測加權平均 70，2026 年最低 74.29（差 4.29 分，滿分 100）')
  expect(reasonText(tech(70, 70), en.fit, 'en')).toContain('exactly at the cut-off')
})
