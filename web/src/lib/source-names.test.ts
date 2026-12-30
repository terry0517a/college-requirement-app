import { isHomePage, sourceName } from './source-names'

test('known sources get an English name in English', () => {
  expect(sourceName('大學甄選入學委員會', 'en')).toBe('College Admissions Committee (CAC, 大學甄選入學委員會)')
  expect(sourceName('大學考試入學分發委員會', 'en')).toBe('University Admission Committee (UAC, 大學考試入學分發委員會)')
  expect(sourceName('College Scorecard (U.S. Department of Education)', 'en')).toBe('College Scorecard (U.S. Department of Education)')
  expect(sourceName('Hipo university-domains-list', 'en')).toBe('Hipo university-domains-list')
  expect(sourceName('大學甄選入學委員會', 'zh')).toBe('大學甄選入學委員會')
})

test('isHomePage', () => {
  expect(isHomePage('https://www.uac.edu.tw/')).toBe(true)
  expect(isHomePage('https://www.uac.edu.tw')).toBe(true)
  expect(isHomePage('https://www.uac.edu.tw/115data/x.pdf')).toBe(false)
  expect(isHomePage('https://collegescorecard.ed.gov/school/?243744')).toBe(false)
  expect(isHomePage('not a url')).toBe(true)
})
