// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import type { FitData } from '@/lib/fit/types'

const prov = { name: 's', url: 'https://example.test/x', fetchedAt: '2025-10-30T03:00:00.000Z' }
const prog = (id: number, subjects: string[], min: number) => ({
  id, instId: 1, nameZh: `系${id}`, nameEn: null, field: null, code: String(id),
  tw: { sieve: { year: 2026, steps: [{ label: 'x', subjects, min }], source: prov }, thresholds: null },
})
const inst = { id: 1, country: 'TW' as const, nameZh: '台大', nameEn: null, region: null, tuition: null, strengthFields: [], sat: null }
const profile = {
  version: 1,
  grades: { system: 'tw_gsat', gsat: { 英文: 15 }, listening: null },
  fields: [], budget: null, residence: { country: 'TW', usState: null }, projects: [], experiences: [],
  updatedAt: '2026-11-16T00:00:00.000Z',
}

beforeEach(() => {
  vi.resetModules()
  window.localStorage.clear()
  window.localStorage.setItem('profile:v1', JSON.stringify(profile))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function mount(data: FitData) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
  const { default: FitSummary } = await import('./FitSummary')
  return render(<FitSummary instId={1} country="TW" labels={zh.fit} />)
}

test('summary counts reach/match/safety but never 資料不足', async () => {
  const { container } = await mount({
    institutions: [inst],
    programs: [prog(1, ['英文'], 15), prog(2, ['英文'], 5), prog(3, ['數學A'], 5)], // match, safety, insufficient
  })
  await waitFor(() => expect(container.querySelector('[data-testid="fit-summary"]')).not.toBeNull())
  expect(container.textContent).toContain('適中 1')
  expect(container.textContent).toContain('保底 1')
  expect(container.textContent).not.toContain('資料不足')
})

test('renders nothing when every program is 資料不足', async () => {
  const { container } = await mount({ institutions: [inst], programs: [prog(3, ['數學A'], 5), prog(4, [], 5)] })
  await new Promise((r) => setTimeout(r, 30))
  expect(container.innerHTML).toBe('')
})

test('special-qualification and old-year programmes are not counted', async () => {
  const old = prog(3, ['英文'], 5)
  old.tw.sieve.year = 2024
  const { container } = await mount({
    institutions: [inst],
    programs: [prog(1, ['英文'], 5), { ...prog(2, ['英文'], 5), nameZh: '希望組甲組' }, old],
  })
  await waitFor(() => expect(container.querySelector('[data-testid="fit-summary"]')).not.toBeNull())
  expect(container.textContent).toBe('適配度（校系數）：保底 1')
})

test('a US school shows its tier, not a count', async () => {
  const { default: en } = await import('@/i18n/en.json')
  const us = { ...inst, id: 2, country: 'US' as const, sat: { p25: 1500, p75: 1570, years: [2024], source: prov } }
  const row = (id: number, code: string) => ({ id, instId: 2, nameZh: null, nameEn: 'x', field: null, code, tw: null })
  window.localStorage.setItem('profile:v1', JSON.stringify({ ...profile, grades: { system: 'us', gpa: null, sat: { rw: 600, math: 600 }, act: null } }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ institutions: [us], programs: [row(1, 'all')] }))))
  const { default: FitSummary } = await import('./FitSummary')
  const { container } = render(<FitSummary instId={2} country="US" labels={en.fit} />)
  await waitFor(() => expect(container.textContent).toBe('Fit: Reach'))
})
