import type { SieveStep, TwApplyRequirement, UacSubject } from '@/db/types'
import type { Locale } from '@/i18n/config'

// The closed vocabulary of Taiwan's admission data. Free text from the source is never translated.

const GSAT: Record<string, string> = {
  國文: 'Chinese',
  英文: 'English',
  數學A: 'Math A',
  數學B: 'Math B',
  社會: 'Social Studies',
  自然: 'Science',
  英聽: 'English listening',
  學測科目組合: 'Subject combination',
}
const SKILLS: Record<string, string> = {
  主修: 'Main instrument',
  副修: 'Second instrument',
  樂理: 'Music theory',
  視唱: 'Sight-singing',
  聽寫: 'Dictation',
  素描: 'Drawing',
  彩繪技法: 'Painting techniques',
  創意表現: 'Creative expression',
  水墨書畫: 'Ink painting and calligraphy',
  美術鑑賞: 'Art appreciation',
  體育百分等級: 'PE test percentile',
}
/** Subject abbreviations printed by the UAC, and their long forms. */
const PLACEMENT: Record<string, string> = {
  國: 'Chinese',
  英: 'English',
  數A: 'Math A',
  數B: 'Math B',
  社: 'Social Studies',
  自: 'Science',
  數甲: 'AST Math A',
  數乙: 'AST Math B',
  數學甲: 'AST Math A',
  數學乙: 'AST Math B',
  物: 'Physics',
  物理: 'Physics',
  化: 'Chemistry',
  化學: 'Chemistry',
  生: 'Biology',
  生物: 'Biology',
  歷: 'History',
  歷史: 'History',
  地: 'Geography',
  地理: 'Geography',
  公: 'Civics',
  公民: 'Civics',
  術: 'Skills test',
  術科: 'Skills test',
}
const STANDARDS: Record<string, string> = { 頂標: 'top', 前標: 'upper', 均標: 'median', 後標: 'lower', 底標: 'bottom' }

/** 國英數A自 -> the four subjects; null when any part is not a GSAT subject. */
function splitCombo(label: string): string[] | null {
  const full: Record<string, string> = { 國: '國文', 英: '英文', 數A: '數學A', 數B: '數學B', 社: '社會', 自: '自然' }
  const out: string[] = []
  let rest = label.replace(/[()+\s]/g, '')
  while (rest) {
    const m = /^(國文?|英文?|數學?[AB]|社會?|自然?)/.exec(rest)
    if (!m) return null
    out.push(full[m[1]] ?? m[1])
    rest = rest.slice(m[1].length)
  }
  return out.length > 0 ? out : null
}

type Step = Pick<SieveStep, 'label' | 'subjects' | 'min_score'>

/** The step's name without the score printed right after it: "(英文+自然)26" -> "英文+自然". */
function stepName(s: Step): string {
  const m = /^(.*?)(\d+(?:\.\d+)?)$/.exec(s.label)
  const name = m && m[1] && s.min_score !== null && Number(m[2]) === Number(s.min_score) ? m[1] : s.label
  return name.replace(/^\((.*)\)$/, '$1')
}

/** The tests of a step that uses a skills test, like 素描 or 素描+國文; null for any other step. */
export function skillTests(s: Step): string[] | null {
  const parts = stepName(s).split('+')
  return parts.some((p) => p in SKILLS) && parts.every((p) => p in SKILLS || p in GSAT) ? parts : null
}

/** Translators for one block. In English the Chinese term follows in brackets the first time only. */
export function twTerms(locale: Locale) {
  const seen = new Set<string>()
  const gloss = (zh: string, en: string | undefined) => {
    if (locale === 'zh' || !en) return zh
    if (seen.has(zh)) return en
    seen.add(zh)
    return `${en} (${zh})`
  }
  const subject = (s: string) => gloss(s, GSAT[s] ?? SKILLS[s])
  const combo = (label: string) => {
    if (locale === 'zh') return label
    if (label in GSAT) return subject(label)
    const parts = splitCombo(label)
    return parts ? parts.map(subject).join(' + ') : label
  }
  return {
    subject,
    combo,
    /** A subject of a placement formula. */
    weight: (s: string) => gloss(s, PLACEMENT[s] ?? GSAT[s]),
    /** A standard, an English listening level or a number of points. */
    value: (v: string) => {
      const points = /^(\d+(?:\.\d+)?)\s*分$/.exec(v)
      if (points) return locale === 'zh' ? `${points[1]} 分` : `${points[1]} points`
      if (locale === 'zh') return v
      const level = /^([ABCF]|\d)級?$/.exec(v)
      if (level) return `Level ${level[1]}`
      return gloss(v, STANDARDS[v])
    },
    step: (s: Step) => {
      const name = stepName(s)
      if (locale === 'zh') return name
      return skillTests(s)?.map(subject).join(' + ') ?? combo(name)
    },
  }
}

const SCHOOL_COURSES: Record<string, string> = {
  國語文: 'Chinese',
  英語文: 'English',
  數學: 'Mathematics',
  物理: 'Physics',
  化學: 'Chemistry',
  生物: 'Biology',
  地科: 'Earth Science',
  歷史: 'History',
  地理: 'Geography',
  公社: 'Civics and Society',
  美術: 'Fine Arts',
  音樂: 'Music',
  藝術: 'Arts',
  體育: 'Physical Education',
  資訊科技: 'Information Technology',
  生活科技: 'Living Technology',
}

const SUBJECT_ORDER = Object.keys(GSAT)
/** [subject, …] pairs in the order the exam lists them; the database returns object keys in its own order. */
export function inSubjectOrder<T>(entries: [string, T][]): [string, T][] {
  const rank = (s: string) => (SUBJECT_ORDER.includes(s) ? SUBJECT_ORDER.indexOf(s) : SUBJECT_ORDER.length)
  return [...entries].sort((a, b) => rank(a[0]) - rank(b[0]))
}

/** What a 繁星推薦 comparison step looks at: 在校學業, 學測國英數A自, 數學學業 or 術科素描. */
export function starItem(item: string, locale: Locale): string {
  if (locale === 'zh') return item
  if (item === '在校學業') return 'School rank, all courses (在校學業)'
  const gsat = /^學測(.+)$/.exec(item)
  const parts = gsat && splitCombo(gsat[1])
  if (parts) return `GSAT ${parts.map((p) => GSAT[p]).join(' + ')} (${item})`
  const course = /^(.+)學業$/.exec(item)
  if (course && SCHOOL_COURSES[course[1]]) return `School rank, ${SCHOOL_COURSES[course[1]]} (${item})`
  if (item.startsWith('術科')) return `Skills test (${item})`
  return item
}

/** True when a step's minimum is not a GSAT level (0 to 15) but a sum or a skills-test score. */
export function isPointScore(s: Step): boolean {
  if (Object.keys(SKILLS).some((k) => s.label.includes(k) || s.subjects.includes(k))) return true
  if (s.subjects.length > 1) return true
  if (s.min_score === null) return false
  const n = Number(s.min_score)
  return !(Number.isInteger(n) && n >= 0 && n <= 15)
}

const plainNumber = (v: string | number) => (Number.isNaN(Number(v)) ? String(v) : String(Number(v)))

/** [subject or combination, standard] of every minimum the requirement sets. */
export function thresholdEntries(r: Pick<TwApplyRequirement, 'thresholds' | 'combos'>): [string, string][] {
  return [
    ...Object.entries(r.thresholds ?? {}),
    ...(r.combos ?? []).map((c): [string, string | null | undefined] => [c.label, c.threshold]),
  ].filter((e): e is [string, string] => Boolean(e[1]))
}

/** [subject or combination, multiplier]; labelled combos replace the unlabelled 學測科目組合 entry. */
export function multiplierEntries(r: Pick<TwApplyRequirement, 'multipliers' | 'combos'>): [string, string][] {
  const combos = (r.combos ?? []).filter((c) => c.multiplier)
  return [
    ...Object.entries(r.multipliers ?? {})
      .filter(([k, v]) => v !== null && !(k === '學測科目組合' && combos.length > 0))
      .map(([k, v]): [string, string] => [k, plainNumber(v!)]),
    ...combos.map((c): [string, string] => [c.label, plainNumber(c.multiplier!)]),
  ]
}

// An empty cell as the parsers write it, also several of them run together ("------").
// "?" is not one: it is ink that could not be read, so something is asked for there.
const EMPTY_CELL = /^[\s\-—－]*$/

/** The extra conditions of a requirement that hold something. */
export function extraEntries(r: Pick<TwApplyRequirement, 'extra'>): [string, string][] {
  return Object.entries(r.extra ?? {}).filter(([, v]) => typeof v === 'string' && !EMPTY_CELL.test(v))
}

/**
 * The results tables of APCS groups print four subjects in one cell, and the reader runs them
 * together: "國文英文數學APCS識讀" with "----10". Which value belongs to which subject is lost.
 */
export const isRunTogether = (column: string) => /apcs/i.test(column) && /[國英數學社自]/.test(column)

/** What the first stage uses besides the GSAT: an APCS level or a skills test, with a level, a multiplier or both. */
export function otherScreens(r: Pick<TwApplyRequirement, 'extra'>): ('APCS' | '術科')[] {
  const names = extraEntries(r).map(([k]) => k)
  return [...(names.some((k) => /apcs/i.test(k)) ? (['APCS'] as const) : []), ...(names.some((k) => k.includes('術科')) ? (['術科'] as const) : [])]
}

/**
 * Full mark of a weighted placement score: every GSAT and AST subject counts up to 60 levels and
 * the skills test up to 100 points (UAC Q&A). Checked for the 113 to 116 academic years only.
 */
export function maxWeightedScore(year: number, subjects: UacSubject[]): number | null {
  if (year < 2024 || subjects.length === 0) return null
  let sum = 0
  for (const s of subjects) {
    if (!(s.subject in PLACEMENT) && !(s.subject in GSAT)) return null
    sum += s.weight * (s.subject.startsWith('術') ? 100 : 60)
  }
  return Math.round(sum * 100) / 100
}
