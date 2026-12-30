import type { CaseStatus, CleanCase } from './types'

/** True when the case holds anything a person typed freely (a name could be in it). */
export function hasFreeText(c: CleanCase): boolean {
  return [c.majorText, c.projectsText, c.experiencesText, c.story].some((t) => t !== null)
}

/**
 * The one rule for what goes public without review: a program cannot recognise a person's
 * name, so text waits for a person; picked values and numbers are published at once.
 */
export function statusForNewCase(c: CleanCase): Extract<CaseStatus, 'pending' | 'published'> {
  return hasFreeText(c) ? 'pending' : 'published'
}
