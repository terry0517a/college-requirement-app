import type { Profile } from './schema'

export type GradeGap = 'needGsat' | 'needTest' | 'needThreeGsat'

/** What is missing before anything in that country can be compared; null when the grades are enough. */
export function gradeGap(profile: Profile, country: 'TW' | 'US'): GradeGap | null {
  const g = profile.grades
  const levels = g?.system === 'tw_gsat' ? Object.keys(g.gsat).length : 0
  if (country === 'TW') return levels > 0 ? null : 'needGsat'
  if (levels >= 3) return null
  if (levels > 0) return 'needThreeGsat'
  return g?.system === 'us' && (g.sat !== null || g.act !== null) ? null : 'needTest'
}
