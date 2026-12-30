// @vitest-environment node
import { reportHref } from './report-link'

test('passes the current path on', () => {
  expect(reportHref('zh', '/zh/schools/1')).toBe('/zh/report?path=%2Fzh%2Fschools%2F1')
})
test('never passes on a manage link, whose path holds a secret token', () => {
  expect(reportHref('en', '/en/cases/manage/abc123')).toBe('/en/report')
  expect(reportHref('en', '/en/Cases/Manage/abc123')).toBe('/en/report')
})
test('no path when it is unknown or the form itself', () => {
  expect(reportHref('zh', null)).toBe('/zh/report')
  expect(reportHref('zh', '/zh/report')).toBe('/zh/report')
})
