// @vitest-environment node
import { formatYears } from './year-list'

test('runs become ranges and gaps stay visible', () => {
  expect(formatYears([2024, 2025, 2026])).toBe('2024–2026')
  expect(formatYears([2022, 2024, 2025], '、')).toBe('2022、2024–2025')
  expect(formatYears([2026])).toBe('2026')
  expect(formatYears([])).toBe('')
})
