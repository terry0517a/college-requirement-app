// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import type { Dictionary } from '@/i18n/dictionaries'
import zh from '@/i18n/zh.json'
import Pagination from './Pagination'

const show = (page: number) =>
  render(<Pagination params={{ page }} total={41} dict={zh as unknown as Dictionary} hrefFor={(n) => `/x?page=${n}`} />)

test('a page that does not exist offers the last one and claims no page number', () => {
  show(500)
  expect(screen.getByRole('link', { name: '回到最後一頁（第 3 頁）' }).getAttribute('href')).toBe('/x?page=3')
  expect(screen.queryByText(/500/)).toBeNull()
})

test('a real page has one label', () => {
  show(3)
  expect(screen.getAllByText(/第 \d+ 頁／共 3 頁/)).toHaveLength(1)
  expect(screen.queryByRole('link', { name: '下一頁' })).toBeNull()
})
