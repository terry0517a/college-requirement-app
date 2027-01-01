import { GSAT_SUBJECTS, type GsatSubject, type Profile } from '@/lib/profile/schema'
import { actToSat, gsatToSat, standardValue, type StandardLabel } from './convert'
import { FIELD_TO_OPENALEX } from './fields'
import { reviewMatch } from './review'
import type { FitInstitution, FitProgram, FitResult, Prov, Reason, Tier } from './types'

export const USD_PER_TWD = 1 / 32
export const TIER_ORDER: Tier[] = ['reach', 'match', 'safety', 'insufficient']

const LABELS: readonly string[] = ['頂標', '前標', '均標', '後標', '底標']
const LISTENING_RANK: Record<string, number> = { A: 3, B: 2, C: 1, F: 0 }
const round10 = (n: number) => Math.round(n / 10) * 10
const isGsat = (s: string): s is GsatSubject => (GSAT_SUBJECTS as readonly string[]).includes(s)

const insufficient = (reason: Reason): FitResult => ({ tier: 'insufficient', score: 0, closeness: 0, bonus: 0, approximate: false, reasons: [reason] })
const reason = (key: Reason['key'], params: Reason['params'] = {}, source?: Prov): Reason =>
  source ? { key, params, source } : { key, params }

/** SAT points that count as one GSAT level when Taiwan and US rows are listed together. Ordering only. */
const SAT_POINTS_PER_LEVEL = 30

type Step = { margin: number; subjects: string; score: number; min: number }
/** How one required standard compares with the profile. */
type Check =
  | { kind: 'met' }
  | { kind: 'below'; gap: number; reason: Reason }
  | { kind: 'missing'; reason: Reason }
  | { kind: 'unknown'; reason: Reason }
const EITHER_MATHS = ['數學A', '數學B'] as const
type Sieve = NonNullable<NonNullable<FitProgram['tw']>['sieve']>

/** The screening step with the smallest margin, or the reason why the steps cannot be compared. */
function weakestStep(gsat: Partial<Record<GsatSubject, number>>, sieve: Sieve): { step: Step } | { blocked: Reason } {
  const steps = sieve.steps.filter((s) => s.min !== null)
  // A step whose subjects could not be identified (empty list) cannot be scored: not enough data.
  for (const s of steps) {
    if (s.subjects.length === 0) return { blocked: reason('unknownSubject', { subject: s.label || '—', year: sieve.year }, sieve.source) }
  }
  let worst: Step | null = null
  for (const s of steps) {
    let total = 0
    for (const subject of s.subjects) {
      if (!isGsat(subject)) return { blocked: reason('otherScreen', { subject }, sieve.source) }
      const level = gsat[subject]
      if (level === undefined) return { blocked: reason('missingSubject', { subject }, sieve.source) }
      total += level
    }
    const min = s.min as number
    const margin = total - min
    if (worst === null || margin < worst.margin) worst = { margin, subjects: s.subjects.join('+'), score: total, min }
  }
  return worst ? { step: worst } : { blocked: reason('noSieve') }
}

/**
 * 四技申請入學: the first stage ranks by the weighted average of the GSAT levels (out of 15) on a
 * scale of 100. The distance is turned back into levels, added up over the subjects that count, so
 * the tiers mean the same as for the sums in individual application.
 */
function techFit(gsat: Partial<Record<GsatSubject, number>>, tech: NonNullable<NonNullable<FitProgram['tw']>['tech']>): FitResult {
  const counted = Object.entries(tech.weights)
  let sum = 0
  let total = 0
  for (const [subject, weight] of counted) {
    if (!isGsat(subject)) return insufficient(reason('otherScreen', { subject }, tech.source))
    const level = gsat[subject]
    if (level === undefined) return insufficient(reason('missingSubject', { subject }, tech.source))
    sum += level * weight
    total += weight
  }
  // A published minimum of 0 is not a score anyone was compared with.
  if (total === 0 || tech.min <= 0) return insufficient(reason('noSieve'))
  const score = Math.round((sum / (15 * total)) * 10000 + 1e-6) / 100
  const gap = Math.round((score - tech.min) * 100) / 100
  const levels = (gap / 100) * 15 * counted.length
  return {
    tier: gap < 0 ? 'reach' : levels < 3 ? 'match' : 'safety',
    score: levels / 3,
    closeness: Math.abs(levels),
    bonus: 0,
    approximate: false,
    reasons: [reason('techMargin', { score, min: tech.min, year: tech.year, margin: gap }, tech.source)],
  }
}

function twFit(profile: Profile, program: FitProgram): FitResult {
  const g = profile.grades
  if (!g || g.system !== 'tw_gsat') return insufficient(reason('needGsat'))
  const tw = program.tw
  if (tw?.tech && !tw.sieve && !tw.thresholds) return techFit(g.gsat, tw.tech)
  const thresholds = tw?.thresholds ?? null
  const sieve = tw?.sieve ?? null

  let usedStandardsYear: number | null = null
  const failures: Reason[] = []
  let shortBy = 0
  const blockers: Reason[] = []
  if (thresholds) {
    const at = { year: thresholds.year }
    const checks = new Map<string, Check>()
    for (const [subject, label] of Object.entries(thresholds.values)) {
      if (subject === '英聽') {
        if (!(label in LISTENING_RANK)) checks.set(subject, { kind: 'unknown', reason: reason('unknownSubject', { subject, ...at }, thresholds.source) })
        else if (g.listening === null) checks.set(subject, { kind: 'missing', reason: reason('missingSubject', { subject, ...at }, thresholds.source) })
        else if (LISTENING_RANK[g.listening] < LISTENING_RANK[label]) {
          checks.set(subject, {
            kind: 'below',
            gap: LISTENING_RANK[label] - LISTENING_RANK[g.listening],
            reason: reason('belowListening', { subject, label, score: g.listening, ...at }, thresholds.source),
          })
        }
        continue
      }
      const std = isGsat(subject) && LABELS.includes(label) ? standardValue(subject, label as StandardLabel, thresholds.year) : null
      if (!isGsat(subject) || !std) {
        const key = isGsat(subject) ? 'unknownSubject' : 'otherScreen'
        checks.set(subject, { kind: 'unknown', reason: reason(key, { subject, ...at }, thresholds.source) })
        continue
      }
      usedStandardsYear = std.year
      const level = g.gsat[subject]
      if (level === undefined) checks.set(subject, { kind: 'missing', reason: reason('missingSubject', { subject, ...at }, thresholds.source) })
      else if (level < std.value) {
        checks.set(subject, {
          kind: 'below',
          gap: std.value - level,
          reason: reason('belowThreshold', { subject, label, value: std.value, score: level, ...at }, thresholds.source),
        })
      } else checks.set(subject, { kind: 'met' })
    }

    // Standards for both maths subjects ask for one of them only (CAC general rules, first-stage screening).
    const maths = EITHER_MATHS.map((s) => checks.get(s))
    if (maths.every((c) => c !== undefined)) {
      for (const s of EITHER_MATHS) checks.delete(s)
      const pair = maths as Check[]
      const unknown = pair.find((c) => c.kind === 'unknown')
      const below = pair.filter((c) => c.kind === 'below')
      if (pair.some((c) => c.kind === 'met')) {
        // one of the two is met: nothing to report
      } else if (unknown) {
        blockers.push(unknown.reason)
      } else if (below.length === 0) {
        blockers.push(reason('missingEitherMaths', at, thresholds.source))
      } else {
        shortBy = Math.max(shortBy, Math.min(...below.map((c) => c.gap)))
        failures.push(...below.map((c) => c.reason), reason('eitherMaths', at, thresholds.source))
      }
    }
    for (const c of checks.values()) {
      if (c.kind === 'below') {
        shortBy = Math.max(shortBy, c.gap)
        failures.push(c.reason)
      } else if (c.kind !== 'met') blockers.push(c.reason)
    }
  }
  const info: Reason[] = []
  if (thresholds && usedStandardsYear !== null && usedStandardsYear !== thresholds.year) {
    info.push(reason('standardsYear', { year: usedStandardsYear }, thresholds.source))
  }

  const hasSteps = sieve !== null && sieve.steps.some((s) => s.min !== null)
  const weakest = hasSteps ? weakestStep(g.gsat, sieve) : null
  const marginReason = (w: Step) =>
    reason('sieveMargin', { margin: w.margin, year: sieve!.year, subjects: w.subjects, score: w.score, min: w.min }, sieve!.source)

  if (failures.length > 0) {
    // Below a required standard is already out; say so for the screening step too when it also falls short.
    const alsoBelow = weakest && 'step' in weakest && weakest.step.margin < 0 ? weakest.step : null
    return {
      tier: 'reach',
      score: -1,
      closeness: Math.max(shortBy, alsoBelow ? -alsoBelow.margin : 0),
      bonus: 0,
      approximate: false,
      reasons: [...failures, ...(alsoBelow ? [marginReason(alsoBelow)] : []), ...info],
    }
  }
  if (blockers.length > 0) return insufficient(blockers[0])
  if (!weakest) return insufficient(reason('noSieve', thresholds ? { year: thresholds.year } : {}, thresholds?.source))
  if ('blocked' in weakest) return insufficient(weakest.blocked)

  const w = weakest.step
  const tier: Tier = w.margin < 0 ? 'reach' : w.margin <= 2 ? 'match' : 'safety'
  return {
    tier,
    score: w.margin / 3,
    closeness: Math.abs(w.margin),
    bonus: 0,
    approximate: false,
    reasons: [marginReason(w), ...info],
  }
}

function usFit(profile: Profile, inst: FitInstitution): FitResult {
  const g = profile.grades
  if (!g) return insufficient(reason('noGrades'))
  let sat: number | null = null
  let approximate = false
  const info: Reason[] = []
  if (g.system === 'tw_gsat') {
    const conv = gsatToSat(g.gsat)
    if (!conv) return insufficient(reason('tooFewSubjects'))
    sat = conv.sat
    approximate = true
    const raw = Object.entries(g.gsat).map(([s, v]) => `${s} ${v}`).join(', ')
    info.push(reason('convertedFromGsat', { sat, percentile: Math.round(conv.percentile * 10) / 10, subjects: conv.subjects, gsat: raw }))
  } else if (g.sat) {
    sat = g.sat.rw + g.sat.math
  } else if (g.act !== null) {
    const conv = actToSat(g.act)
    if (conv === null) return insufficient(reason('needTest'))
    sat = conv
    approximate = true
    info.push(reason('convertedFromAct', { act: g.act, sat }))
  } else {
    return insufficient(reason('needTest'))
  }
  if (!inst.sat) return insufficient(reason('noSatRange'))
  const { p25, p75, years, source, act } = inst.sat
  if (act) {
    approximate = true
    info.push(reason('rangeFromAct', { p25: Math.round(act.p25), p75: Math.round(act.p75) }))
  }
  const tier: Tier = sat < p25 ? 'reach' : sat <= p75 ? 'match' : 'safety'
  const mid = (p25 + p75) / 2
  const score = (sat - mid) / Math.max(p75 - p25, 10)
  const edge = tier === 'safety' ? p75 : p25
  return {
    tier,
    score,
    closeness: Math.abs(sat - edge) / SAT_POINTS_PER_LEVEL,
    bonus: 0,
    approximate,
    reasons: [reason('satVsRange', { sat, p25: round10(p25), p75: round10(p75), years: years.join(',') }, source), ...info],
  }
}

export function modifiers(profile: Profile, inst: FitInstitution): { delta: number; reasons: Reason[] } {
  let delta = 0
  const reasons: Reason[] = []
  const wanted = new Set(profile.fields.flatMap((f) => FIELD_TO_OPENALEX[f] ?? []))
  const matched = inst.strengthFields.filter((f) => wanted.has(f))
  if (matched.length > 0) {
    delta += 0.5
    reasons.push(reason('strengthMatch', { fields: matched.join(', ') }))
  }
  if (profile.budget && inst.tuition) {
    const t = inst.tuition
    const inState = profile.residence.country === 'US' && profile.residence.usState !== null && profile.residence.usState === inst.region
    const basis = inState && t.local !== null ? 'local' : 'out_of_state'
    const tuition = basis === 'local' ? t.local : t.outOfState
    if (tuition !== null && t.currency === 'USD') {
      const fixed = profile.budget.currency === 'TWD'
      const budgetUsd = fixed ? profile.budget.amount * USD_PER_TWD : profile.budget.amount
      const within = tuition <= budgetUsd
      delta += within ? 0.5 : -0.5
      reasons.push(reason(within ? 'withinBudget' : 'overBudget', { tuition, budget: Math.round(budgetUsd), year: t.year, basis }))
      if (fixed) reasons.push(reason('fixedRate', { rate: 32 }))
    }
  }
  return { delta, reasons }
}

function reviewReasons(profile: Profile, program: FitProgram): Reason[] {
  const match = reviewMatch(profile, program)
  if (!match) return []
  const { year, source } = program.tw!.review!
  const codes = match.codes.join(',')
  return [match.pct === null ? reason('reviewItemsNoPct', { codes, year }, source) : reason('reviewItems', { codes, pct: match.pct, year }, source)]
}

export function computeFit(profile: Profile, program: FitProgram, inst: FitInstitution): FitResult {
  if (!profile.grades) return insufficient(reason('noGrades'))
  const base = inst.country === 'TW' ? twFit(profile, program) : usFit(profile, inst)
  // Told, never counted: no source says how much a competition or a club is worth.
  const review = reviewReasons(profile, program)
  if (base.tier === 'insufficient') return { ...base, reasons: [...base.reasons, ...review] }
  const m = modifiers(profile, inst)
  return { ...base, score: base.score + m.delta, bonus: m.delta, reasons: [...base.reasons, ...m.reasons, ...review] }
}

export function summarize(results: FitResult[]): Record<Tier, number> {
  const out: Record<Tier, number> = { reach: 0, match: 0, safety: 0, insufficient: 0 }
  for (const r of results) out[r.tier]++
  return out
}
