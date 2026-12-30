import { strengthFieldLabel, STRENGTH_FIELDS_ZH } from './strength-labels'

test('all 26 OpenAlex fields have a Chinese label', () => {
  const labels = Object.values(STRENGTH_FIELDS_ZH)
  expect(labels).toHaveLength(26)
  expect(new Set(labels).size).toBe(26)
  for (const l of labels) expect(l).toMatch(/^[\u4e00-\u9fff、]+$/)
})
test('zh translates, en keeps the source name', () => {
  expect(strengthFieldLabel('Physics and Astronomy', 'zh')).toBe('物理與天文')
  expect(strengthFieldLabel('Physics and Astronomy', 'en')).toBe('Physics and Astronomy')
})
test('unknown names fall back to the original', () => {
  expect(strengthFieldLabel('Unknown', 'zh')).toBe('Unknown')
  expect(strengthFieldLabel('constructor', 'zh')).toBe('constructor')
})
