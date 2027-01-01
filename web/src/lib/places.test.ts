import { placeName } from './places'

test('a Taiwanese city is named in the page\'s language, a US one as it is', () => {
  const hsinchu = { country: 'TW' as const, city: '新竹市', region: null }
  expect(placeName(hsinchu, 'zh')).toBe('新竹市')
  expect(placeName(hsinchu, 'en')).toBe('Hsinchu City')
  expect(placeName({ country: 'US', city: 'Stanford', region: 'CA' }, 'zh')).toBe('Stanford, CA')
  expect(placeName({ country: 'TW', city: null, region: null }, 'en')).toBe('')
})
