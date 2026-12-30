// The profile form's state (everything as typed), its checks, and its draft. Browser-safe.
import { GSAT_SUBJECTS, LIMITS, parseProfile, type Profile } from './schema'

export type FormItem = { type: string; name: string; summary: string; year: string; duration: string }
export type FormState = {
  system: '' | 'tw_gsat' | 'us'
  gsat: Record<string, string>
  listening: string
  gpa: string
  satRw: string
  satMath: string
  act: string
  fields: string[]
  budgetAmount: string
  currency: 'TWD' | 'USD'
  country: 'TW' | 'US' | 'other'
  usState: string
  projects: FormItem[]
  experiences: FormItem[]
}

export const blankForm = (): FormState => ({
  system: 'tw_gsat', gsat: {}, listening: '', gpa: '', satRw: '', satMath: '', act: '', fields: [],
  budgetAmount: '', currency: 'TWD', country: 'TW', usState: '', projects: [], experiences: [],
})

const toItem = (type: string, name: string, summary: string, year: number | null, duration: string): FormItem => ({
  type, name, summary, year: year === null ? '' : String(year), duration,
})

export function fromProfile(p: Profile): FormState {
  const s = blankForm()
  const g = p.grades
  if (!g) s.system = ''
  if (g?.system === 'tw_gsat') {
    s.system = 'tw_gsat'
    for (const [k, v] of Object.entries(g.gsat)) s.gsat[k] = String(v)
    s.listening = g.listening ?? ''
  } else if (g?.system === 'us') {
    s.system = 'us'
    s.gpa = g.gpa === null ? '' : String(g.gpa)
    s.satRw = g.sat ? String(g.sat.rw) : ''
    s.satMath = g.sat ? String(g.sat.math) : ''
    s.act = g.act === null ? '' : String(g.act)
  }
  s.fields = p.fields
  if (p.budget) {
    s.budgetAmount = String(p.budget.amount)
    s.currency = p.budget.currency
  }
  s.country = p.residence.country
  s.usState = p.residence.usState ?? ''
  s.projects = p.projects.map((x) => toItem(x.type, x.name, x.summary, x.year, ''))
  s.experiences = p.experiences.map((x) => toItem(x.type, x.name, x.summary, null, x.duration))
  return s
}

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v))

const ROC_OFFSET = 1911
const MIN_YEAR = 1990
const MAX_YEAR = 2100

/**
 * A project year as typed. ROC years (民國) are converted, and `fromRoc` lets the form say so.
 * null: neither a western year from 1990 to 2100 nor its ROC equivalent.
 */
export function parseYear(text: string): { year: number | null; fromRoc: number | null } | null {
  const t = text.trim()
  if (t === '') return { year: null, fromRoc: null }
  if (!/^\d{2,4}$/.test(t)) return null
  const n = Number(t)
  const inRange = (y: number) => y >= MIN_YEAR && y <= MAX_YEAR
  if (inRange(n)) return { year: n, fromRoc: null }
  return inRange(n + ROC_OFFSET) ? { year: n + ROC_OFFSET, fromRoc: n } : null
}

export function toProfile(s: FormState): Profile | null {
  let grades: unknown = null
  if (s.system === 'tw_gsat') {
    const gsat: Record<string, number> = {}
    for (const k of GSAT_SUBJECTS) if (s.gsat[k] !== undefined && s.gsat[k] !== '') gsat[k] = Number(s.gsat[k])
    grades = { system: 'tw_gsat', gsat, listening: s.listening || null }
  } else if (s.system === 'us') {
    const rw = numOrNull(s.satRw)
    const math = numOrNull(s.satMath)
    grades = {
      system: 'us',
      gpa: numOrNull(s.gpa),
      sat: rw !== null && math !== null ? { rw, math } : null,
      act: numOrNull(s.act),
    }
  }
  const amount = numOrNull(s.budgetAmount)
  return parseProfile({
    version: 1,
    grades,
    fields: s.fields,
    budget: amount !== null ? { amount, currency: s.currency } : null,
    residence: { country: s.country, usState: s.country === 'US' ? s.usState.trim().toUpperCase() : null },
    projects: s.projects.map((x) => ({ type: x.type, name: x.name, summary: x.summary, year: parseYear(x.year)?.year ?? null })),
    experiences: s.experiences.map((x) => ({ type: x.type, name: x.name, summary: x.summary, duration: x.duration })),
    updatedAt: new Date().toISOString(),
  })
}

export type FormErrorKey = 'needSystem' | 'needGsat' | 'needSatOrAct' | 'satBoth' | 'outOfRange' | 'usState' | 'year'
/** `id` is the id of the field to correct. */
export type FormError = { id: string; key: FormErrorKey }

/** Everything that must be corrected before saving: saving never drops a typed value silently. */
export function validateForm(s: FormState): FormError[] {
  const out: FormError[] = []
  const bad = (id: string, key: FormErrorKey) => out.push({ id, key })
  const outside = (text: string, min: number, max: number, step: number | null) => {
    const n = numOrNull(text)
    return n !== null && !(n >= min && n <= max && (step === null || n % step === 0))
  }
  if (s.system === '') bad('pf-system', 'needSystem')
  if (s.system === 'tw_gsat' && !GSAT_SUBJECTS.some((k) => (s.gsat[k] ?? '') !== '')) bad(`pf-gsat-${GSAT_SUBJECTS[0]}`, 'needGsat')
  if (s.system === 'us') {
    const rw = s.satRw.trim() !== ''
    const math = s.satMath.trim() !== ''
    if (outside(s.gpa, 0, 4, null)) bad('pf-gpa', 'outOfRange')
    if (outside(s.satRw, 200, 800, 10)) bad('pf-satrw', 'outOfRange')
    if (outside(s.satMath, 200, 800, 10)) bad('pf-satmath', 'outOfRange')
    if (rw !== math) bad(rw ? 'pf-satmath' : 'pf-satrw', 'satBoth')
    if (outside(s.act, 1, 36, 1)) bad('pf-act', 'outOfRange')
    if (!rw && !math && s.act.trim() === '') bad('pf-satrw', 'needSatOrAct')
  }
  const amount = numOrNull(s.budgetAmount)
  if (amount !== null && !(Number.isFinite(amount) && amount > 0)) bad('pf-budget', 'outOfRange')
  if (s.country === 'US' && !/^([A-Za-z]{2})?$/.test(s.usState.trim())) bad('pf-state', 'usState')
  s.projects.forEach((x, i) => {
    if (parseYear(x.year) === null) bad(`projects-${i}-year`, 'year')
  })
  return out
}

/** Equal for two forms exactly when they mean the same: used to notice unsaved changes. */
export function formKey(s: FormState): string {
  return JSON.stringify({ ...blankForm(), ...s, gsat: GSAT_SUBJECTS.map((k) => s.gsat[k] ?? ''), fields: [...s.fields].sort() })
}

/** A stored draft, repaired where it is damaged; null when there is nothing to use. */
export function parseDraft(raw: string): FormState | null {
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const s = blankForm()
  const str = (x: unknown) => (typeof x === 'string' ? x : '')
  const oneOf = <T extends string>(x: unknown, all: readonly T[], other: T): T => (all.includes(x as T) ? (x as T) : other)
  const items = (x: unknown): FormItem[] =>
    (Array.isArray(x) ? x : [])
      .filter((i) => typeof i === 'object' && i !== null && typeof i.name === 'string' && typeof i.type === 'string')
      .slice(0, LIMITS.items)
      .map((i) => ({ type: i.type, name: i.name, summary: str(i.summary), year: str(i.year), duration: str(i.duration) }))
  const gsat = typeof o.gsat === 'object' && o.gsat !== null ? (o.gsat as Record<string, unknown>) : {}
  for (const k of GSAT_SUBJECTS) if (typeof gsat[k] === 'string') s.gsat[k] = gsat[k]
  for (const k of ['listening', 'gpa', 'satRw', 'satMath', 'act', 'budgetAmount', 'usState'] as const) s[k] = str(o[k])
  s.system = oneOf(o.system, ['', 'tw_gsat', 'us'], s.system)
  s.currency = oneOf(o.currency, ['TWD', 'USD'], s.currency)
  s.country = oneOf(o.country, ['TW', 'US', 'other'], s.country)
  s.fields = Array.isArray(o.fields) ? o.fields.filter((f): f is string => typeof f === 'string') : []
  s.projects = items(o.projects)
  s.experiences = items(o.experiences)
  return s
}
