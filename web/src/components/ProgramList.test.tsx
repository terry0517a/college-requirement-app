// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import ProgramList, { type ProgramRow } from './ProgramList'
import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'

afterEach(cleanup)

const row = (id: number, nameZh: string, field: ProgramRow['field'], extra: Partial<ProgramRow> = {}): ProgramRow => ({
  id, nameZh, nameEn: null, field, hasApply: true, hasSieve: false, distribution: null, hasTech: false, tech: null, hasStar: false, oldOnly: false, ...extra,
})
const cs = { code: 'cs', label: '資訊' }
const biz = { code: 'business', label: '商管' }
const many: ProgramRow[] = [
  row(1, '資訊工程學系', cs, { hasSieve: true, distribution: { year: 2026, minScore: 62.75 } }),
  row(2, '資訊管理學系', cs),
  ...Array.from({ length: 9 }, (_, i) => row(10 + i, `企業管理學系${i}組`, biz)),
  row(30, '通識學程', null),
  row(40, '資訊工業學系', cs, { oldOnly: true }),
]
const show = (rows = many) => render(<ProgramList rows={rows} locale="zh" labels={zh.school} noData="資料不足" />)
const main = () => screen.getByRole('table', { name: '校系列表' })
const names = () => within(main()).queryAllByRole('link').map((a) => a.textContent)

test('lists every program; count and chips show the numbers', () => {
  show()
  expect(names()).toHaveLength(12)
  expect(screen.getByRole('status').textContent).toBe('顯示 12／12 個校系')
  expect(screen.getByRole('button', { name: '資訊 2' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '商管 9' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '未分類 1' })).toBeTruthy()
})
test('typing narrows the list and the chip counts', () => {
  show()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '資工' } })
  expect(names()).toEqual(['資訊工程學系'])
  expect(screen.getByRole('status').textContent).toBe('顯示 1／12 個校系')
  expect(screen.getByRole('button', { name: '商管 0' })).toBeTruthy()
})
test('a chip narrows by field and pressing it again clears it', () => {
  show()
  const chip = screen.getByRole('button', { name: '資訊 2' })
  fireEvent.click(chip)
  expect(chip.getAttribute('aria-pressed')).toBe('true')
  expect(names()).toEqual(['資訊工程學系', '資訊管理學系'])
  fireEvent.click(chip)
  expect(names()).toHaveLength(12)
})
test('no match says so and can be cleared', () => {
  show()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '法律' } })
  expect(screen.getByText(zh.school.filterNone)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh.school.filterClear }))
  expect(names()).toHaveLength(12)
})
test('old programs sit in a closed group with a reason', () => {
  const { container } = show()
  const group = container.querySelector('details')!
  expect(group.open).toBe(false)
  expect(group.querySelector('summary')!.textContent).toBe('只有舊年度資料的校系（1）')
  expect(group.textContent).toContain(zh.school.oldNote)
  expect(group.textContent).toContain('資訊工業學系')
  expect(names()).not.toContain('資訊工業學系')
})
test('the old group opens when it holds the only match', () => {
  const { container } = show()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '工業' } })
  expect(container.querySelector('details')!.open).toBe(true)
  expect(screen.queryByText(zh.school.filterNone)).toBeNull()
})
test('the placement mark carries the newest score and year', () => {
  show()
  const r = within(main()).getByRole('row', { name: /資訊工程學系/ })
  expect(r.textContent).toContain('62.75 (2026)')
  expect(within(r).getAllByRole('cell')).toHaveLength(4)
  expect(within(r).getByRole('rowheader').textContent).toContain('資訊工程學系')
})
test('header cells have a scope', () => {
  show()
  for (const h of within(main()).getAllByRole('columnheader')) expect(h.getAttribute('scope')).toBe('col')
})
test('short lists have no filter box', () => {
  show(many.slice(0, 3))
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(names()).toHaveLength(3)
})
test('a program without any data says so', () => {
  show([row(1, '建築學系', null, { hasApply: false })])
  expect(main().textContent).toContain('資料不足')
})
test('English labels', () => {
  render(<ProgramList rows={many} locale="en" labels={en.school} noData="Not enough data" />)
  expect(screen.getByRole('status').textContent).toBe('Showing 12 of 12 programs')
})

test('a route gets a column only when the school uses it', () => {
  show([row(1, '工業管理系', biz, { hasApply: false, hasTech: true, tech: { year: 2026, minScore: 77.78 } })])
  expect(within(main()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['校系', '科系領域', '四技申請最低標準'])
  expect(within(main()).getAllByRole('cell').at(-1)!.textContent).toContain('77.78 (2026)')
  cleanup()
  show([row(1, '歷史學系', biz, { hasStar: true })])
  expect(within(main()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['校系', '科系領域', '個人申請標準', '繁星標準'])
})

test('English page: the translated name leads to the page, the official Chinese one stands under it', () => {
  const rows = [row(1, '資訊管理學系', cs, { nameEn: 'Department of Information Management' }), row(2, '向日葵聯合招生', null)]
  render(<ProgramList rows={rows} locale="en" labels={en.school} noData="Not enough data" />)
  expect(screen.getByRole('link', { name: 'Department of Information Management' })).toBeTruthy()
  expect(screen.getByText('資訊管理學系').getAttribute('lang')).toBe('zh-Hant')
  expect(screen.getAllByText('向日葵聯合招生')).toHaveLength(1)
})
