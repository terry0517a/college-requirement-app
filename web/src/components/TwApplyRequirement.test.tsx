// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import TwApplyRequirement from './TwApplyRequirement'
import zh from '@/i18n/zh.json'
import type { TwApplyRequirement as Requirement } from '@/db/types'
import type { Dictionary } from '@/i18n/dictionaries'

afterEach(cleanup)

const base = { cac_code: '001012', quota: 5, thresholds: {}, multipliers: {}, extra: {} } as unknown as Requirement

test('a year read from a partly unreadable image says so', () => {
  render(<TwApplyRequirement requirement={{ ...base, sieve_partial: true }} locale="zh" dict={zh as Dictionary} />)
  expect(screen.getByText(zh.program.sievePartial)).toBeTruthy()
})

test('a clean year has no such note', () => {
  render(<TwApplyRequirement requirement={base} locale="zh" dict={zh as Dictionary} />)
  expect(screen.queryByText(/無法辨識/)).toBeNull()
})

it('leaves out extra entries that have no value', () => {
  const requirement = { ...base, extra: { 主修樂器: '鋼琴', 篩選順序八: '' } } as unknown as Requirement
  render(<TwApplyRequirement requirement={requirement} locale="zh" dict={zh as Dictionary} />)
  expect(document.body.textContent).toContain('主修樂器 鋼琴')
  expect(document.body.textContent).not.toContain('篩選順序八')
})
