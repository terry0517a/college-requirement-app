/** JSON shapes stored in jsonb columns (see the cac-apply design doc 5.1). */

export type TwApplyStage2 = {
  gsat_weights?: Record<string, number | null>
  stage1_pct?: number | null
  items?: { name: string; threshold: string | null; pct: number | null }[]
  tiebreak_order?: string[]
  review_items?: string | null
  exam_date?: string | null
  expected_candidates?: number | null
  fee?: number | null
  website?: string | null
}

export type TwApplyRequirement = {
  cac_code: string
  group: string | null
  gender: string | null
  quota: number | null
  thresholds: Record<string, string | null>
  multipliers: Record<string, number | null>
  /** Screening lines on a sum of subjects; missing on rows written before the pipeline stored them. */
  combos?: { label: string; multiplier?: string | null; threshold?: string | null }[]
  extra: Record<string, string>
  /** Set when the screening image was partly unreadable and only matched rows were kept. */
  sieve_partial?: boolean
  stage2?: TwApplyStage2
  sources?: { sieve_image?: string; rules_page?: string }
}

type Range = { p25: number; p75: number } | null

export type UsSatRequirement = {
  sat: { rw: Range; math: Range; total: Range }
  act: { composite: Range }
}

export type SieveStep = {
  order: number
  label: string
  subjects: string[]
  /** Production stores a string ("12"); queries coerce to number | null before components see it. */
  min_score: number | string | null
}

export type UacSubject = { subject: string; weight: number }

/** 四技申請入學 (JCTV): one year's rules of a technical university's programme. */
export type TwTechRequirement = {
  code: string
  /** GSAT subjects that count, with their weights. */
  weights: Record<string, number>
  quota: number | null
  interviews: number | null
  fee: number | null
  gender: string | null
  gsat_pct: number | null
  items: { name: string; pct: number | null }[]
  tiebreak: string[]
}
/** Extra first-stage places for an APCS result: the level, and the minimum average among those who have it. */
export type TwTechDetail = { apcs?: { level: number; score: number | null } }

/** 繁星推薦 (CAC): the cut-offs of one programme and year. */
export type TwStarDetail = {
  code: string
  quota: number | null
  /** Group 8 (medicine) lists who passed the screening; an interview follows. */
  counts: 'admitted' | 'screened'
  thresholds: Record<string, { standard: string; level?: number }>
  skills: Record<string, { standard: string; points?: string }>
  rounds: { round: number; admitted: number | null; criteria: { item: string; value: string | null; tie?: boolean }[] }[]
}
