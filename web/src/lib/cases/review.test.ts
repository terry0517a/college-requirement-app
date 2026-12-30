import { hasFreeText, statusForNewCase } from './review'
import type { CleanCase } from './types'

const picked: CleanCase = {
  institutionId: 1,
  programId: 101,
  majorText: null,
  applyYear: 115,
  channel: 'tw_apply',
  result: 'admitted',
  scores: { gsat: { 國文: 13 } },
  projectsText: null,
  experiencesText: null,
  story: null,
}

test('a case made only of picked values and numbers is published at once', () => {
  expect(hasFreeText(picked)).toBe(false)
  expect(statusForNewCase(picked)).toBe('published')
})

test.each(['majorText', 'projectsText', 'experiencesText', 'story'] as const)('any text in %s waits for review', (field) => {
  const c = { ...picked, [field]: '王小明' }
  expect(hasFreeText(c)).toBe(true)
  expect(statusForNewCase(c)).toBe('pending')
})
