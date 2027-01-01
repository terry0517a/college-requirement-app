import type { Locale } from '@/i18n/config'
import type { Profile } from '@/lib/profile/schema'
import { displayName } from '@/lib/names'
import { computeFit } from './compute'
import { reviewMatch, type ReviewMatch } from './review'
import { latestSieveYear, oldYearOf, specialOf, type Special, type SpecialKind } from './special'
import type { FitData, FitInstitution, FitProgram, FitResult, Tier } from './types'

export type ResultRow = {
  program: FitProgram
  inst: FitInstitution
  fit: FitResult
  special: Special | null
  /** Year of the newest data when it is older than the newest screening year on the site. */
  oldYear: number | null
  /** What the student entered that the programme names among the documents it reviews. */
  review: ReviewMatch | null
}
export type ResultGroups = { tiers: Record<Tier, ResultRow[]>; special: ResultRow[]; old: ResultRow[] }
export type SortKey = 'closest' | 'school' | 'review'

/**
 * Programs in scope with their fit. The scope is one chosen field, else the interest fields, else
 * all Taiwan programs and only whole-school (code 'all') US rows.
 */
export function buildRows(profile: Profile, data: FitData[], field: string | null = null): ResultRow[] {
  const out: ResultRow[] = []
  const wanted = new Set(field ? [field] : profile.fields)
  for (const d of data) {
    const insts = new Map(d.institutions.map((i) => [i.id, i]))
    const latest = latestSieveYear(d)
    for (const program of d.programs) {
      const inst = insts.get(program.instId)
      if (!inst) continue
      const inScope =
        wanted.size > 0
          ? program.field !== null && wanted.has(program.field)
          : inst.country === 'TW' || program.code === 'all'
      if (!inScope) continue
      out.push({
        program,
        inst,
        fit: computeFit(profile, program, inst),
        special: inst.country === 'TW' ? specialOf(program.nameZh) : null,
        oldYear: oldYearOf(program, latest),
        review: reviewMatch(profile, program),
      })
    }
  }
  return out
}

/** Splits rows into the tiers and the two groups that are not ordinary choices this year. */
export function groupRows(rows: ResultRow[], qualifiesFor: readonly SpecialKind[]): ResultGroups {
  const out: ResultGroups = { tiers: { reach: [], match: [], safety: [], insufficient: [] }, special: [], old: [] }
  for (const row of rows) {
    if (row.oldYear !== null) out.old.push(row)
    else if (row.special && !qualifiesFor.includes(row.special.kind)) out.special.push(row)
    else out.tiers[row.fit.tier].push(row)
  }
  return out
}

const norm = (s: string) => s.toLowerCase().replaceAll('臺', '台')

/** Every word of the query occurs in the school's or the programme's names; 臺 and 台 match each other. */
export function matchesText(row: ResultRow, q: string): boolean {
  const words = norm(q).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const { inst, program } = row
  const text = norm([inst.nameZh, inst.nameEn, program.nameZh, program.nameEn].filter(Boolean).join('\n'))
  return words.every((w) => text.includes(w))
}

/**
 * 'closest': nearest to the cut-off first, then budget/strength, then school. 'review': programmes that
 * name what the student entered first, the heaviest document review on top. Returns a new array.
 */
export function sortRows(rows: ResultRow[], sort: SortKey, locale: Locale): ResultRow[] {
  const collator = new Intl.Collator(locale === 'zh' ? 'zh-TW' : 'en')
  const school = new Map<number, string>()
  for (const r of rows) school.set(r.inst.id, displayName(locale, r.inst.nameZh, r.inst.nameEn))
  const bySchool = (a: ResultRow, b: ResultRow) =>
    a.inst.id === b.inst.id ? 0 : collator.compare(school.get(a.inst.id)!, school.get(b.inst.id)!)
  const unknown = (r: ResultRow) => (r.fit.tier === 'insufficient' ? 1 : 0)
  const byDistance = (a: ResultRow, b: ResultRow) =>
    unknown(a) - unknown(b) || a.fit.closeness - b.fit.closeness || b.fit.bonus - a.fit.bonus
  const share = (r: ResultRow) => (r.review ? (r.review.pct ?? 0) : -1)
  return [...rows].sort((a, b) =>
    (sort === 'review' ? share(b) - share(a) : 0) ||
    (sort === 'school' ? bySchool(a, b) || byDistance(a, b) : byDistance(a, b) || bySchool(a, b)) || a.program.id - b.program.id,
  )
}
