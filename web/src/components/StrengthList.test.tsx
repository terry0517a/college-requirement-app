// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import StrengthList from './StrengthList'
import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import type { Dictionary } from '@/i18n/dictionaries'

afterEach(cleanup)
const strengths = {
  fields: [{ name: 'Physics and Astronomy', works: 35045 }],
  topics: [{ name: 'Particle physics', field: 'Physics and Astronomy', works: 900 }],
  source: null, fetchedAt: null, checked: true,
}
const empty = { ...strengths, fields: [], topics: [] }

test('zh: Chinese field names, counts with their meaning, no position', () => {
  const { container } = render(<StrengthList strengths={strengths} locale="zh" dict={zh as Dictionary} />)
  expect(container.textContent).toContain('物理與天文')
  expect(container.textContent).not.toContain('Physics and Astronomy')
  expect(container.textContent).toContain('Particle physics')
  expect(container.textContent).toContain('研究論文 35,045 篇')
  expect(container.textContent).not.toMatch(/第.*名/)
  expect(screen.getByText(zh.school.strengthsNote)).toBeTruthy()
})
test('en: research papers', () => {
  const { container } = render(<StrengthList strengths={strengths} locale="en" dict={en as Dictionary} />)
  expect(container.textContent).toContain('Research papers: 35,045')
  expect(container.textContent).not.toContain('#')
})
test('empty: not reached yet, or looked up without a match', () => {
  render(<StrengthList strengths={{ ...empty, checked: false }} locale="zh" dict={zh as Dictionary} />)
  expect(screen.getByText(zh.school.strengthsPending)).toBeTruthy()
  cleanup()
  render(<StrengthList strengths={empty} locale="zh" dict={zh as Dictionary} />)
  expect(screen.getByText(zh.school.strengthsNone)).toBeTruthy()
})
