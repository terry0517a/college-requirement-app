// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import CompareFit from './CompareFit'

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const props = { programId: 101, country: 'TW' as const, labels: zh.fit, prompt: zh.compare.fitPrompt, locale: 'zh' as const }

test('without a profile: a link to the profile page', () => {
  render(<CompareFit {...props} />)
  expect(screen.getByRole('link', { name: '填寫成績後顯示' }).getAttribute('href')).toBe('/zh/profile')
})
test('with a profile: no prompt', () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"institutions":[],"programs":[]}')))
  window.localStorage.setItem(
    'profile:v1',
    JSON.stringify({
      version: 1,
      grades: { system: 'tw_gsat', gsat: { 英文: 13 }, listening: null },
      fields: [],
      budget: null,
      residence: { country: 'TW', usState: null },
      projects: [],
      experiences: [],
      updatedAt: '2026-11-16T00:00:00.000Z',
    }),
  )
  render(<CompareFit {...props} />)
  expect(screen.queryByRole('link')).toBeNull()
})
