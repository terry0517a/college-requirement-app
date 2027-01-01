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

describe('APCS tables, whose columns the reader ran together', () => {
  // As stored for a real APCS group: four subjects in one heading, four values in one text.
  const extra = { 國文英文數學APCS識讀: '----10', '?國文英文數學APCs識讀': '--前標2', 篩選倍率學會自然APCS實作題: '------', 主修樂器: '鋼琴' }
  const text = () => document.body.textContent

  it('says that APCS is used and where to look, instead of printing the jumble', () => {
    render(<TwApplyRequirement requirement={{ ...base, extra } as unknown as Requirement} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('主修樂器 鋼琴')
    expect(text()).toContain('另採計 APCS，各科檢定標準和篩選倍率請看原圖')
    expect(text()).not.toMatch(/國文英文|學會自然|--/)
    cleanup()
    render(<TwApplyRequirement requirement={{ ...base, extra } as unknown as Requirement} locale="en" dict={en as unknown as Dictionary} />)
    expect(text()).toContain('APCS scores are used too; see the original image for the standards and multipliers')
  })

  it('keeps an APCS column that was read cleanly, and says nothing when the cells are empty', () => {
    render(<TwApplyRequirement requirement={{ ...base, extra: { 'APCS 程式識讀': '2級，倍率 10' } } as unknown as Requirement} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('APCS 程式識讀 2級，倍率 10')
    expect(text()).not.toContain('另採計')
    cleanup()
    render(<TwApplyRequirement requirement={{ ...base, extra: { 國文英文數學APCS識讀: '------', 術科主修倍率: '--' } } as unknown as Requirement} locale="zh" dict={zh as Dictionary} />)
    expect(text()).not.toContain('APCS')
    expect(text()).not.toContain('術科')
  })
})

describe('requirement values', () => {
  const requirement = {
    ...base,
    thresholds: { 英文: '頂標', 數學A: '頂標', 英聽: 'A級' },
    multipliers: { 英文: '3', 學測科目組合: '10' },
    stage2: {
      exam_date: '116.5.15 至 116.5.16',
      fee: 1500,
      review_items: '修課紀錄(A)、多元表現(F、J)、其他(R.自傳)',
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
    expect(screen.getAllByRole('listitem').slice(0, 3).map((li) => li.textContent)).toEqual([
      'Course records', 'Activities and achievements: self-directed study plan and results, competition results', 'Other: 自傳',
    ])
    expect(text()).toContain(en.program.quoted)
  })

  it('quotes review materials written in another form as they are', () => {
    const r = { ...base, stage2: { review_items: '高中在校成績證明、自傳' } } as unknown as Requirement
    render(<TwApplyRequirement requirement={r} locale="zh" dict={zh as Dictionary} />)
    expect(text()).toContain('高中在校成績證明、自傳')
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
