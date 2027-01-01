// Shared data shapes for fit computation. Browser-safe: no server imports.

export type Prov = { name: string; url: string; fetchedAt: string }
export type FitInstitution = {
  id: number
  country: 'TW' | 'US'
  nameZh: string | null
  nameEn: string | null
  region: string | null
  tuition: { year: number; local: number | null; outOfState: number | null; currency: string } | null
  strengthFields: string[]
  /** `act` is set when the school publishes only an ACT range and p25 / p75 were converted from it. */
  sat: { p25: number; p75: number; years: number[]; source: Prov; act?: { p25: number; p75: number } } | null
}
export type FitProgram = {
  id: number
  instId: number
  nameZh: string | null
  nameEn: string | null
  field: string | null
  code: string | null
  tw: {
    sieve: { year: number; steps: { label: string; subjects: string[]; min: number | null }[]; source: Prov } | null
    thresholds: { year: number; values: Record<string, string>; source: Prov } | null
    /** 四技申請入學: the published minimum is a weighted average of GSAT levels on a scale of 100. */
    tech?: { year: number; weights: Record<string, number>; min: number; source: Prov } | null
    /** Second-stage document review: the letter codes the rules name (see review.ts) and its share of the final score. */
    review?: { year: number; codes: string; pct: number | null; source: Prov }
  } | null
}
export type FitData = { institutions: FitInstitution[]; programs: FitProgram[] }
export type Tier = 'reach' | 'match' | 'safety' | 'insufficient'
export type ReasonKey =
  | 'noGrades'
  | 'needGsat'
  | 'missingSubject'
  | 'missingEitherMaths'
  | 'unknownSubject'
  | 'otherScreen'
  | 'belowThreshold'
  | 'eitherMaths'
  | 'belowListening'
  | 'noSieve'
  | 'sieveMargin'
  | 'techMargin'
  | 'standardsYear'
  | 'noSatRange'
  | 'needTest'
  | 'tooFewSubjects'
  | 'satVsRange'
  | 'convertedFromGsat'
  | 'convertedFromAct'
  | 'rangeFromAct'
  | 'strengthMatch'
  | 'withinBudget'
  | 'overBudget'
  | 'fixedRate'
  | 'reviewItems'
  | 'reviewItemsNoPct'
export type Reason = { key: ReasonKey; params: Record<string, string | number>; source?: Prov }
export type FitResult = {
  tier: Tier
  score: number
  /** Distance to the cut-off in GSAT levels, 0 = exactly on it. Only for ordering a list. */
  closeness: number
  /** Budget and research-strength adjustment: breaks ties in a list, never changes the tier. */
  bonus: number
  approximate: boolean
  reasons: Reason[]
}
