// What a programme asks for in its second-stage document review (審查資料), and which of it the
// student has. Browser-safe: no server imports.
//
// The rules name the items by letter, from one table that holds for every programme (招生簡章
// 「審查資料項目內容對照表」): A-Q have fixed names, R-T are written by the department itself.
import type { TwApplyStage2 } from '@/db/types'
import type { ExperienceType, Profile, ProjectType } from '@/lib/profile/schema'
import type { FitProgram } from './types'

export const REVIEW_GROUPS = ['修課紀錄', '課程學習成果', '多元表現', '學習歷程自述', '其他'] as const
export type ReviewGroup = { group: (typeof REVIEW_GROUPS)[number]; codes: ReviewCode[]; own: string[] }
export const REVIEW_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'] as const
export type ReviewCode = (typeof REVIEW_CODES)[number]
const isCode = (s: string): s is ReviewCode => (REVIEW_CODES as readonly string[]).includes(s)

/**
 * The official item each kind of entry belongs to. School work made into a project or portfolio can
 * be a course result (C, D, E) or a work of one's own (K), so both count. There is no item for an
 * internship.
 */
export const ITEM_CODES: Record<ProjectType | ExperienceType, ReviewCode[]> = {
  competition: ['J'],
  project: ['C', 'K'],
  portfolio: ['C', 'K'],
  research: ['D', 'E', 'K'],
  club: ['G'],
  leadership: ['H'],
  volunteer: ['I'],
  internship: [],
  other: [],
}

/** Splits at 、 outside brackets; null when a bracket is never closed. */
function split(s: string): string[] | null {
  const out = ['']
  let depth = 0
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (depth < 0) return null
    if (ch === '、' && depth === 0) out.push('')
    else out[out.length - 1] += ch
  }
  return depth === 0 ? out : null
}

/** "修課紀錄(A)、多元表現(F、J)、其他(R.自傳)" by group, or null for a text in any other form. */
export function parseReviewItems(text: string | null | undefined): ReviewGroup[] | null {
  const parts = split((text ?? '').replaceAll('（', '(').replaceAll('）', ')').trim())
  if (!parts) return null
  const out: ReviewGroup[] = []
  for (const part of parts) {
    const m = part.trim().match(/^([^()]+)\(([\s\S]*)\)$/)
    const group = REVIEW_GROUPS.find((g) => g === m?.[1].trim())
    const items = m && split(m[2])
    if (!group || !items) return null
    const g: ReviewGroup = { group, codes: [], own: [] }
    for (const raw of items) {
      const item = raw.trim()
      const own = item.match(/^[R-T][.．]\s*([\s\S]+)$/)
      if (isCode(item)) g.codes.push(item)
      else if (own) g.own.push(own[1])
      // A 、 inside what the department wrote.
      else if (group === '其他' && g.own.length > 0 && item) g.own[g.own.length - 1] += `、${item}`
      else return null
    }
    out.push(g)
  }
  return out
}

/** Percent of the final score the document review counts for, where the rules state it. */
export function reviewShare(items: TwApplyStage2['items']): number | null {
  return items?.find((i) => i.name.trim() === '審查資料')?.pct ?? null
}

/** The official codes of what the student entered, in the order of the table. */
export function experienceCodes(profile: Profile): ReviewCode[] {
  const has = new Set([...profile.projects, ...profile.experiences].filter((x) => x.name.trim() !== '').flatMap((x) => ITEM_CODES[x.type]))
  return REVIEW_CODES.filter((c) => has.has(c))
}

export type ReviewMatch = { codes: ReviewCode[]; pct: number | null }

/** Which of the student's entries the programme names among the documents it reviews; null for none. */
export function reviewMatch(profile: Profile, program: FitProgram): ReviewMatch | null {
  const review = program.tw?.review
  if (!review) return null
  const codes = experienceCodes(profile).filter((c) => review.codes.includes(c))
  return codes.length > 0 ? { codes, pct: review.pct } : null
}
