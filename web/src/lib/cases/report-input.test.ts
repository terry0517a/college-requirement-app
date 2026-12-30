import { checkReport, cleanReportPath, readReportInput, type ReportInput } from './report-input'

const NOW = new Date('2026-12-01T02:00:00Z')
const good: ReportInput = {
  locale: 'zh', path: '/zh/schools/1', kind: 'other', message: '這裡怪怪的', website: '', startedAt: String(NOW.getTime() - 6000),
}

test.each([
  ['/zh/programs/101', '/zh/programs/101'],
  ['/zh/compare?ids=1,2', '/zh/compare?ids=1,2'],
  ['/zh/schools/1#cases', '/zh/schools/1'],
  ['/', '/'],
])('keeps a same-site path: %s', (raw, out) => expect(cleanReportPath(raw)).toBe(out))

test.each([
  '', 'zh/schools', 'https://evil.example/', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example',
  'javascript:alert(1)', '/.//evil.example', '/' + 'a'.repeat(400), '/zh/%zz',
])('refuses anything else: %j', (raw) => expect(cleanReportPath(raw)).toBeNull())

test('a private manage link never keeps its token', () => {
  const token = 'a'.repeat(64)
  for (const p of [`/zh/cases/manage/${token}`, `/zh/cases/manage/${token}?x=1`, `/en/cases/m%61nage/${token}`, `/zh/../zh/cases/manage/${token}/`]) {
    expect(cleanReportPath(p) ?? '').not.toContain(token)
  }
  expect(cleanReportPath(`/zh/cases/manage/${token}`)).toBe('/zh/cases/manage')
})

test('a good report is trimmed; a bad path is dropped, not an error', () => {
  expect(checkReport({ ...good, message: '  a\u0000b  ', path: 'https://evil.example' }, NOW)).toEqual({
    ok: true, value: { locale: 'zh', path: null, kind: 'other', message: 'ab' },
  })
})

test('format checks: kind, empty and long messages', () => {
  const codes = (o: Partial<ReportInput>) => {
    const r = checkReport({ ...good, ...o }, NOW)
    return r.ok === false ? r.errors.map((e) => `${e.field}:${e.code}`) : r.ok
  }
  expect(codes({ kind: '' })).toEqual(['kind:kindRequired'])
  expect(codes({ kind: 'toString' })).toEqual(['kind:kindRequired'])
  expect(codes({ message: '   ' })).toEqual(['message:messageRequired'])
  expect(codes({ message: '字'.repeat(1001) })).toEqual(['message:tooLong'])
  expect(codes({ message: '😀'.repeat(1000) })).toBe(true)
  expect(codes({ startedAt: String(NOW.getTime() - 1000) })).toEqual(['form:tooFast'])
  expect(codes({ startedAt: '' })).toEqual(['form:tooFast'])
})

test('contact details in the message are refused', () => {
  const r = checkReport({ ...good, message: '我的 line 是 xiaoming' }, NOW)
  expect(r).toEqual({ ok: false, errors: [{ field: 'message', reason: 'contact', code: 'contact_social' }] })
})

test('readReportInput takes known text fields only and bounds their length', () => {
  const f = new FormData()
  f.set('locale', 'fr'); f.set('kind', 'name'); f.set('message', new Blob(['x'])); f.set('path', '/zh')
  expect(readReportInput(f)).toEqual({ input: { locale: 'zh', path: '/zh', kind: 'name', message: '', website: '', startedAt: '' } })
  f.set('message', 'x'.repeat(10_001))
  expect(readReportInput(f)).toEqual({ errors: [{ field: 'message', reason: 'format', code: 'tooLong' }] })
})
