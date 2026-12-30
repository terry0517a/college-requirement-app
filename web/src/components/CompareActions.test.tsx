// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { COMPARE_KEY, readList, writeList } from '@/lib/local-lists'
import { CompareClear, CompareListSync, CompareRemove } from './CompareActions'

// next/link without a router: run onNavigate on click, as Next does for an in-app navigation.
vi.mock('next/link', () => ({
  default: ({ onNavigate, prefetch, scroll, ...p }: ComponentProps<'a'> & { onNavigate?: () => void; prefetch?: boolean; scroll?: boolean }) => {
    void prefetch
    void scroll
    return <a {...p} onClick={(e) => (e.preventDefault(), onNavigate?.())} />
  },
}))

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

test('remove links to the set without that id and drops it from the stored list', () => {
  writeList(COMPARE_KEY, [1, 2, 3])
  render(<CompareRemove locale="zh" ids={[1, 2, 3]} id={2} name="音樂學系" labels={{ removeOne: '移除', removeNamed: '移除 {name}' }} />)
  const a = screen.getByRole('link', { name: '移除 音樂學系' })
  expect(a.getAttribute('href')).toBe('/zh/compare?ids=1,3')
  fireEvent.click(a)
  expect(readList(COMPARE_KEY)).toEqual([1, 3])
})
test('clearing a shared comparison leaves the rest of the own list alone', () => {
  writeList(COMPARE_KEY, [2, 9])
  render(<CompareClear locale="zh" ids={[1, 2]} label="清空" />)
  fireEvent.click(screen.getByRole('link', { name: '清空' }))
  expect(readList(COMPARE_KEY)).toEqual([9])
})
test('going back after a removal puts the stored list back too', () => {
  writeList(COMPARE_KEY, [1, 2, 3])
  render(<CompareClear locale="zh" ids={[1, 2, 3]} label="清空" />)
  fireEvent.click(screen.getByRole('link', { name: '清空' }))
  const { rerender } = render(<CompareListSync ids={[]} />)
  expect(readList(COMPARE_KEY)).toEqual([])
  rerender(<CompareListSync ids={[1, 2, 3]} />)
  expect(readList(COMPARE_KEY)).toEqual([1, 2, 3])
})
test('going back never overwrites a list changed in the meantime, nor adopts a shared set', () => {
  writeList(COMPARE_KEY, [1, 2, 3])
  render(<CompareRemove locale="zh" ids={[1, 2, 3]} id={3} name="x" labels={{ removeOne: '移除', removeNamed: '移除 {name}' }} />)
  fireEvent.click(screen.getByRole('link'))
  writeList(COMPARE_KEY, [1, 2, 7])
  render(<CompareListSync ids={[1, 2, 3]} />)
  expect(readList(COMPARE_KEY)).toEqual([1, 2, 7])
  render(<CompareListSync ids={[50, 51]} />)
  expect(readList(COMPARE_KEY)).toEqual([1, 2, 7])
})
