import { compareHref, MAX_COMPARE, parseCompareIds } from './compare-params'

test('parseCompareIds', () => {
  expect(parseCompareIds('101,abc,101,0,1001,102,103,1101')).toEqual([101, 1001, 102, 103])
  expect(parseCompareIds(undefined)).toEqual([])
  expect(parseCompareIds(['5,6', '7'])).toEqual([5, 6])
  expect(MAX_COMPARE).toBe(4)
})
test('compareHref writes the ids, and an empty set stays an explicit empty set', () => {
  expect(compareHref('zh', [101, 1002])).toBe('/zh/compare?ids=101,1002')
  expect(parseCompareIds('101,1002')).toEqual([101, 1002])
  // "?ids=" (cleared) differs from no ids at all, which reopens the stored list
  expect(compareHref('en', [])).toBe('/en/compare?ids=')
  expect(parseCompareIds('')).toEqual([])
})
