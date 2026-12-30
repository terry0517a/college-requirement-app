import { parseDay, parsePage, validRowId } from './admin-input'

test('days', () => {
  expect(parseDay('2026-06-15')).toBe('2026-06-15')
  expect(parseDay('2028-02-29')).toBe('2028-02-29')
  for (const bad of ['', '2026-02-29', '2026-04-31', '2026-13-01', '1999-01-01', ' 2026-06-15', 20260615, null]) expect(parseDay(bad)).toBeNull()
})

test('ids and pages', () => {
  expect([1, 2147483647].every(validRowId)).toBe(true)
  expect([0, -1, 1.5, NaN, 2147483648, '1', null].some(validRowId)).toBe(false)
  expect(['3', '', 'x', '-4', '99999999', '1.5'].map(parsePage)).toEqual([3, 1, 1, 1, 10000, 1])
})
