// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import UsAdmissionTable from './UsAdmissionTable'
import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import type { Dictionary } from '@/i18n/dictionaries'
import type { UsAdmission } from '@/lib/queries/school'

afterEach(cleanup)
const r = (p25: number, p75: number) => ({ p25, p75 })
const us = (years: UsAdmission['years']): UsAdmission => ({ allProgramId: 1, years, sources: [] })
const full = { year: 2024, admissionRate: 0.0361, sat: { rw: r(740, 780), math: r(770, 800), total: r(1510, 1580) }, act: { composite: r(34, 35) } }

test('scores: accessible table that says what the year means', () => {
  render(<UsAdmissionTable us={us([full])} locale="en" dict={en as Dictionary} />)
  expect(screen.getByRole('table', { name: /Admission rate and test scores/ })).toBeTruthy()
  expect(screen.getByRole('columnheader', { name: 'Data year (e.g. 2024 = 2024–25)' }).getAttribute('scope')).toBe('col')
  expect(screen.getByRole('rowheader').textContent).toContain('2024')
  expect(screen.getByRole('table').textContent).toContain('1510–1580')
})
test('no scores in any year: an explanation instead of dashes', () => {
  const { container } = render(<UsAdmissionTable us={us([{ year: 2024, admissionRate: 0.65, sat: null, act: null }])} locale="zh" dict={zh as Dictionary} />)
  expect(screen.getByText(zh.school.noTests)).toBeTruthy()
  expect(screen.getByRole('link', { name: zh.school.noTestsLink }).getAttribute('href')).toContain('collegeboard.org')
  expect(screen.getAllByRole('columnheader')).toHaveLength(2)
  expect(container.textContent).not.toContain('—')
  expect(container.textContent).toContain('65.0%')
})
test('ranges that are all null count as no scores', () => {
  const none = { sat: { rw: null, math: null, total: null }, act: { composite: null } }
  render(<UsAdmissionTable us={us([{ year: 2024, admissionRate: 0.65, ...none }])} locale="zh" dict={zh as Dictionary} />)
  expect(screen.getByText(zh.school.noTests)).toBeTruthy()
})
