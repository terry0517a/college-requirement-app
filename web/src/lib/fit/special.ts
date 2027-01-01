import { SPECIAL_GROUPS, type SpecialKind, type SpecialRule } from './data/special-groups'
import type { FitData, FitProgram } from './types'

export type { SpecialKind } from './data/special-groups'
export const SPECIAL_KINDS: SpecialKind[] = ['disadvantaged', 'publicFunded', 'youthSavings', 'male', 'female']

export type Special = { kind: SpecialKind; rule: SpecialRule }

/** The special qualification a programme name points to, or null for an ordinary programme. */
export function specialOf(nameZh: string | null): Special | null {
  if (!nameZh) return null
  const hit = SPECIAL_GROUPS.find((g) => nameZh.includes(g.text))
  if (hit) return { kind: hit.kind, rule: hit.rule }
  // CAC publishes separate cut-offs for men and women where a programme has a quota for each.
  if (/[(（]男[)）]/.test(nameZh)) return { kind: 'male', rule: 'required' }
  if (/[(（]女[)）]/.test(nameZh)) return { kind: 'female', rule: 'required' }
  return null
}

/** Newest year with first-stage screening results anywhere in the data; null when there are none. */
export function latestSieveYear(data: FitData): number | null {
  let latest: number | null = null
  for (const p of data.programs) {
    const y = p.tw?.sieve?.year ?? p.tw?.tech?.year
    if (y !== undefined && (latest === null || y > latest)) latest = y
  }
  return latest
}

/**
 * The year of a programme's newest data when that is older than `latest` (renamed, regrouped,
 * closed, or not published yet), else null. Without screening results its standards' year counts.
 */
export function oldYearOf(program: FitProgram, latest: number | null): number | null {
  const year = program.tw?.sieve?.year ?? program.tw?.thresholds?.year ?? program.tw?.tech?.year
  return latest !== null && year !== undefined && year < latest ? year : null
}
