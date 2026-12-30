// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import DistributionTable from './DistributionTable'
import Glossary from './Glossary'
import SiblingPrograms, { SiblingHint } from './SiblingPrograms'
import SieveTable from './SieveTable'
import SourceLine from './SourceLine'
import en from '@/i18n/en.json'
import zh from '@/i18n/zh.json'
import type { Dictionary } from '@/i18n/dictionaries'
import type { ProgramDetail } from '@/lib/queries/program'

afterEach(cleanup)
const zhDict = zh as Dictionary
const enDict = en as Dictionary
const src = { source: { name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/a.png' }, fetchedAt: '2026-12-15T03:00:00.000Z' }
const text = () => document.body.textContent ?? ''

const sieve: ProgramDetail['twSieve'] = [
  { year: 2026, tiebreak: '同級分超額篩選', ...src, steps: [
    { order: 1, label: '國文13', subjects: ['國文'], min_score: 13 },
    { order: 2, label: '國英數A自58', subjects: ['國文', '英文', '數學A', '自然'], min_score: 58 },
  ] },
  { year: 2025, tiebreak: null, ...src, steps: [{ order: 1, label: '主修84.36', subjects: [], min_score: 84.36 }] },
]

test('sieve table: year, step and the right score label, in an accessible table', () => {
  render(<SieveTable rows={sieve} dict={zhDict} locale="zh" />)
  const table = screen.getByRole('table', { name: zh.program.sieveHistory })
  const y = within(table).getByRole('rowheader', { name: /115 學年度（2026 年入學）/ })
  expect(y.closest('tr')!.textContent).toContain('最低級分 13')
  expect(y.closest('tr')!.textContent).toContain('最低分數 58')
  expect(text()).toContain('最低分數 84.36')
  expect(text()).not.toContain('最低級分 84.36')
  for (const h of within(table).getAllByRole('columnheader')) expect(h.getAttribute('scope')).toBe('col')
})

test('sieve table in English', () => {
  render(<SieveTable rows={sieve} dict={enDict} locale="en" />)
  expect(text()).toContain('2026 entry (ROC year 115)')
  expect(text()).toContain('Minimum score 84.36')
  expect(text()).toContain('English (英文) + Math A (數學A) + Science (自然)')
})

test('distribution table shows the full mark of the weighted score', () => {
  const rows: ProgramDetail['twDistribution'] = [
    { year: 2026, minScore: 228.5, admittedCount: 35, tiebreak: null, ...src, subjects: [{ subject: '數甲', weight: 1.25 }, { subject: '物', weight: 1 }, { subject: '化', weight: 1 }, { subject: '英', weight: 1 }] },
    { year: 2025, minScore: 10, admittedCount: 3, tiebreak: null, ...src, subjects: [{ subject: '不明', weight: 1 }] },
  ]
  render(<DistributionTable rows={rows} dict={zhDict} locale="zh" />)
  expect(text()).toContain('滿分 255')
  expect(text().match(/滿分/g)).toHaveLength(1)
  expect(screen.getByRole('table', { name: zh.program.distribution })).toBeTruthy()
  cleanup()
  render(<DistributionTable rows={rows} dict={enDict} locale="en" />)
  expect(text()).toContain('AST Math A (數甲) ×1.25')
})

test('one source line with a link per year and the newest date', () => {
  render(
    <SourceLine locale="zh" dict={zhDict} rows={[
      { year: 2026, source: { name: '大學甄選入學委員會', url: 'https://x.test/115' }, fetchedAt: '2026-11-06T03:00:00Z' },
      { year: 2025, source: { name: '大學甄選入學委員會', url: 'https://x.test/114' }, fetchedAt: '2026-12-15T03:00:00Z' },
      { year: 2024, source: { name: '大學甄選入學委員會', url: 'javascript:alert(1)' }, fetchedAt: '2026-12-15T03:00:00Z' },
    ]} />,
  )
  expect(document.querySelectorAll('p')).toHaveLength(1)
  expect(text()).toBe('來源：大學甄選入學委員會（113／114／115 學年度公告） · 抓取日期：2026-12-15')
  expect(screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['114', 'https://x.test/114'],
    ['115', 'https://x.test/115'],
  ])
  cleanup()
  render(<SourceLine locale="en" dict={enDict} rows={[{ year: 2026, ...src }]} />)
  expect(text()).toBe('Source: College Admissions Committee (CAC, 大學甄選入學委員會), announcements for 2026 entry · Retrieved: 2026-12-15')
})

const siblings = [
  { id: 2, nameZh: '醫學系(公費)', apply: true, sieve: true, distribution: false },
  { id: 3, nameZh: '醫學系(自費)', apply: false, sieve: false, distribution: true },
]

test('sibling list marks what each programme has', () => {
  render(<SiblingPrograms siblings={siblings} dict={zhDict} locale="zh" />)
  const item = screen.getByRole('link', { name: '醫學系(自費)' }).closest('li')!
  expect(screen.getByRole('link', { name: '醫學系(自費)' }).getAttribute('href')).toBe('/zh/programs/3')
  expect(within(item).getByText(/分發分數/).textContent).toBe('有分發分數')
  expect(within(item).getByText(/篩選結果/).textContent).toBe('沒有篩選結果')
})

test('sibling hint links only to programmes that have the block', () => {
  render(<SiblingHint siblings={siblings} block="distribution" dict={zhDict} locale="zh" />)
  expect(text()).toBe('分發入學分數在「醫學系(自費)」')
  cleanup()
  const { container } = render(<SiblingHint siblings={[siblings[0]]} block="distribution" dict={zhDict} locale="zh" />)
  expect(container.innerHTML).toBe('')
})

test('glossary: collapsed, every entry links an official page, five standards table', () => {
  for (const [dict, locale] of [[zhDict, 'zh'], [enDict, 'en']] as const) {
    render(<Glossary dict={dict} locale={locale} />)
    expect(document.querySelector('details')!.open).toBe(false)
    for (const id of ['level', 'standards', 'check', 'multiplier', 'tiebreak', 'weighted', 'names']) {
      const links = [...document.querySelectorAll<HTMLAnchorElement>(`#term-${id} a`)]
      expect(links.length, id).toBeGreaterThan(0)
      for (const a of links) expect(new URL(a.href).hostname).toMatch(/^www\.(ceec|cac|uac)\.edu\.tw$/)
    }
    const row = within(screen.getByRole('table', { hidden: true })).getByRole('rowheader', { name: /數學B|Math B/, hidden: true }).closest('tr')!
    expect([...row.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['11', '9', '5', '3', '2'])
    cleanup()
  }
})
