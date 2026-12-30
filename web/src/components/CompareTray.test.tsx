// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import { COMPARE_KEY, writeList } from '@/lib/local-lists'
import CompareTray from './CompareTray'

const { path } = vi.hoisted(() => ({ path: { current: '/zh' } }))
vi.mock('next/navigation', () => ({ usePathname: () => path.current }))

beforeEach(() => {
  window.localStorage.clear()
  writeList(COMPARE_KEY, [101, 102])
})
afterEach(cleanup)

test('shows the selection on other pages', () => {
  path.current = '/zh/schools/1'
  render(<CompareTray locale="zh" labels={zh.compare} />)
  expect(screen.getByText('已選 2 個校系')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe('/zh/compare?ids=101,102')
})
test('is hidden on the comparison page itself', () => {
  path.current = '/zh/compare'
  const { container } = render(<CompareTray locale="zh" labels={zh.compare} />)
  expect(container.innerHTML).toBe('')
})
