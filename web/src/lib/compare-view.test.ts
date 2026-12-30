import { groupSources, stepSubjects } from './compare-view'

test('stepSubjects names the subjects without the score the label ends with', () => {
  expect(stepSubjects({ order: 1, label: '(英文+自然)26', subjects: ['英文', '自然'], min_score: 26 })).toBe('英文＋自然')
  // CAC shortens names in the label: the parsed subjects are the readable form
  expect(stepSubjects({ order: 1, label: '國英數B社39', subjects: ['國文', '英文', '數學B', '社會'], min_score: 39 })).toBe('國文＋英文＋數學B＋社會')
  expect(stepSubjects({ order: 2, label: '數學A15', subjects: ['數學A'], min_score: 15 })).toBe('數學A')
})
test('stepSubjects falls back to the label when no subject was recognised', () => {
  expect(stepSubjects({ order: 1, label: '主修84.36', subjects: [], min_score: 84.36 })).toBe('主修')
  expect(stepSubjects({ order: 1, label: '主修84.50', subjects: [], min_score: 84.5 })).toBe('主修')
  expect(stepSubjects({ order: 1, label: '(APCS識讀+APCS實作)6', subjects: [], min_score: 6 })).toBe('APCS識讀＋APCS實作')
  expect(stepSubjects({ order: 1, label: '術科(主修)60', subjects: [], min_score: 60 })).toBe('術科(主修)')
})
test('stepSubjects keeps a trailing number that is not the score', () => {
  expect(stepSubjects({ order: 1, label: '數學A15', subjects: [], min_score: null })).toBe('數學A15')
  expect(stepSubjects({ order: 1, label: '術科2', subjects: [], min_score: 60 })).toBe('術科2')
})
test('stepSubjects translates known subjects only', () => {
  const names = { 英文: 'English', 自然: 'Science' }
  expect(stepSubjects({ order: 1, label: '(英文+自然)26', subjects: ['英文', '自然'], min_score: 26 }, names)).toBe('English + Science')
  expect(stepSubjects({ order: 1, label: '主修80', subjects: [], min_score: 80 }, names)).toBe('主修')
})

const home = 'https://www.uac.edu.tw/'
test('groupSources: one entry per source, its yearly files as links under their topic', () => {
  const g = groupSources([
    { name: 'UAC', url: home, fetchedAt: '2026-12-16T00:00:00.000Z', topic: 'program', year: null },
    { name: 'CAC', url: 'https://c/1.png', fetchedAt: '2026-11-06T00:00:00.000Z', topic: 'requirement', year: 2026 },
    { name: 'UAC', url: 'https://u/115', fetchedAt: '2026-12-16T00:00:00.000Z', topic: 'admission', year: 2026 },
    { name: 'UAC', url: 'https://u/114', fetchedAt: '2026-12-10T00:00:00.000Z', topic: 'admission', year: 2025 },
  ])
  expect(g).toEqual([
    {
      name: 'UAC',
      url: home,
      from: '2026-12-10T00:00:00.000Z',
      to: '2026-12-16T00:00:00.000Z',
      topics: [{ topic: 'admission', links: [{ url: 'https://u/115', year: 2026 }, { url: 'https://u/114', year: 2025 }] }],
    },
    // a single address needs no list: the name itself is the link
    { name: 'CAC', url: 'https://c/1.png', from: '2026-11-06T00:00:00.000Z', to: '2026-11-06T00:00:00.000Z', topics: [] },
  ])
})
test('groupSources: several files and no home page leave the name unlinked; repeats collapse', () => {
  const a = { name: 'S', url: 'https://s/a', fetchedAt: '2026-01-01T00:00:00.000Z', topic: 'tuition' as const, year: 2024 }
  const b = { ...a, url: 'https://s/b', topic: 'strengths' as const, year: null }
  const [g] = groupSources([a, a, b])
  expect(g.url).toBeNull()
  expect(g.topics).toEqual([
    { topic: 'tuition', links: [{ url: 'https://s/a', year: 2024 }] },
    { topic: 'strengths', links: [{ url: 'https://s/b', year: null }] },
  ])
})
