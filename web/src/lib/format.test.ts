import { fillTemplate, formatDate, formatEntryYear, formatMoney, formatPercent, formatRange, formatRocDates, formatTwd } from './format'

test('formatDate renders YYYY-MM-DD in Asia/Taipei', () => {
  expect(formatDate(new Date('2026-10-30T03:00:00Z'), 'zh')).toBe('2026-10-30')
  // 17:00 UTC is already the next day in Taipei (UTC+8)
  expect(formatDate(new Date('2026-10-30T17:00:00Z'), 'en')).toBe('2026-10-31')
  expect(formatDate('2026-10-30T03:00:00Z', 'en')).toBe('2026-10-30')
})

test('formatMoney', () => {
  expect(formatMoney(null, 'USD', 'zh')).toBe('—')
  expect(formatMoney(68544, 'USD', 'en')).toBe('$68,544')
  expect(formatMoney(12000, 'USD', 'zh')).toContain('12,000')
})

test('formatPercent', () => {
  expect(formatPercent(0.0361, 'en')).toBe('3.6%')
  expect(formatPercent(0.9164, 'zh')).toBe('91.6%')
  expect(formatPercent(null, 'zh')).toBe('—')
})

test('formatRange', () => {
  expect(formatRange({ p25: 740, p75: 780 })).toBe('740–780')
  expect(formatRange(null)).toBe('—')
})

test('fillTemplate inserts user text literally, in one pass', () => {
  expect(fillTemplate('{school} {program} {year}', { school: 'A$&B', program: "$'x$`{year}", year: '115' })).toBe(
    "A$&B $'x$`{year} 115",
  )
  expect(fillTemplate('{a} {missing}', { a: '1' })).toBe('1 {missing}')
})

test('formatEntryYear names the ROC academic year and the year of entry', () => {
  expect(formatEntryYear(2027, 'zh')).toBe('116 學年度（2027 年入學）')
  expect(formatEntryYear(2027, 'en')).toBe('2027 entry (ROC year 116)')
})

test('formatRocDates converts single dates, ranges and lists', () => {
  expect(formatRocDates('116.5.16', 'zh')).toBe('2027/5/16（民國 116 年）')
  expect(formatRocDates('116.5.16', 'en')).toBe('16 May 2027')
  expect(formatRocDates('116.5.15 至 116.5.16', 'zh')).toBe('2027/5/15 至 2027/5/16（民國 116 年）')
  expect(formatRocDates('116.5.15 至 116.5.16', 'en')).toBe('15–16 May 2027')
  expect(formatRocDates('116.5.30至116.6.2', 'en')).toBe('30 May 2027 – 2 June 2027')
  expect(formatRocDates('116.5.15 116.5.22', 'zh')).toBe('2027/5/15、2027/5/22（民國 116 年）')
  expect(formatRocDates('116.5.15 116.5.22', 'en')).toBe('15 May 2027, 22 May 2027')
  expect(formatRocDates('116.05.09', 'en')).toBe('9 May 2027')
})

test('formatRocDates leaves text it cannot parse as it is', () => {
  for (const s of ['', '詳見簡章', '116.5.16 上午', '116.13.1', '116.2.30', '116.5', '2027.5.16', '116.5.15 至', '至 116.5.15'])
    expect(formatRocDates(s, 'zh')).toBe(s)
})

test('formatTwd', () => {
  expect(formatTwd(1500, 'zh')).toBe('新臺幣 1,500 元')
  expect(formatTwd(1500, 'en')).toBe('NT$1,500')
})
