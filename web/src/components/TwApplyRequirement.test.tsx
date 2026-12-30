// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import TwApplyRequirement from './TwApplyRequirement'
import en from '@/i18n/en.json'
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

describe('requirement values', () => {
  const requirement = {
    ...base,
    thresholds: { 英文: '頂標', 數學A: '頂標', 英聽: 'A級' },
    multipliers: { 英文: '3', 學測科目組合: '10' },
    stage2: {
      exam_date: '116.5.15 至 116.5.16',
      fee: 1500,
      review_items: '修課紀錄(A)',
      items: [{ name: '審查資料', threshold: '70分', pct: 50 }],
    },
  } as unknown as Requirement
  const text = () => document.body.textContent

  it('zh: dates, fee and points', () => {
    render(<TwApplyRequirement requirement={requirement} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('2027/5/15 至 2027/5/16（民國 116 年）')
    expect(text()).toContain('新臺幣 1,500 元')
    expect(text()).toContain('學測科目組合 ×10')
    expect(text()).not.toContain(zh.program.quoted)
  })

  it('en: closed vocabulary translated, free text marked as quoted', () => {
    render(<TwApplyRequirement requirement={requirement} locale="en" dict={en as Dictionary} />)
    expect(text()).toContain('English (英文): top (頂標), Math A (數學A): top, English listening (英聽): Level A')
    expect(text()).toContain('15–16 May 2027')
    expect(text()).toContain('NT$1,500')
    expect(text()).toContain('70 points')
    expect(text()).toContain('修課紀錄(A)')
    expect(text()).toContain(en.program.quoted)
  })

  it('shows labelled combinations instead of the unlabelled entry', () => {
    const r = { ...requirement, combos: [{ label: '國英數A自', multiplier: '3' }] } as Requirement
    render(<TwApplyRequirement requirement={r} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('國英數A自 ×3')
    expect(text()).not.toContain('學測科目組合')
  })

  it('shows a combination that only has a threshold, in both languages', () => {
    const r = { ...base, combos: [{ label: '國英社', threshold: '前標' }] } as Requirement
    render(<TwApplyRequirement requirement={r} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('國英社 前標')
    expect(text()).not.toContain('×')
    cleanup()
    render(<TwApplyRequirement requirement={r} locale="en" dict={en as Dictionary} />)
    expect(text()).toContain('Chinese (國文) + English (英文) + Social Studies (社會): upper (前標)')
  })
})
