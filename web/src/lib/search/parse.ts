import { aliasDomains, aliasPrefixes } from './aliases'
import { chineseTerm, englishTerm, type ProgramTerm } from './programs'
import { compact, fold, hasCjk, words } from './text'

/** How to recognise a school. Any of the three is enough. */
export type SchoolTerm = {
  /** Schools a short name stands for, most likely first. */
  domains: string[]
  /** Chinese text the school name contains (folded, no spaces). */
  zh: string | null
  /** English words of the school name; with a short name they must be whole words. */
  words: string[]
  wholeWords: boolean
  /** A long single word may also sit across a space: "yangming" for "Yang Ming". */
  joined: string | null
}

export type SearchPlan = {
  school: SchoolTerm
  program: ProgramTerm | null
  /** Tried only when the whole query matches nothing: 台大資工 = school 台大 + programme 資工. */
  splits: { school: SchoolTerm; schoolText: string; program: ProgramTerm }[]
}

const MAX_SPLITS = 6
const STOPWORDS = new Set(['of', 'the', 'and', 'at', 'in', 'for'])

const significant = (list: string[]) => {
  const rest = list.filter((w) => !STOPWORDS.has(w))
  return rest.length > 0 ? rest : list
}

function schoolTerm(text: string): SchoolTerm {
  const domains = aliasDomains(text)
  const latin = hasCjk(text) ? [] : significant(words(text))
  return {
    domains,
    // 海大 is not a part of 東海大學, nor 暨大 of 資料科學暨大數據.
    zh: (domains.length > 0 && text.endsWith('大') ? null : compact(text)) || null,
    words: latin,
    wholeWords: domains.length > 0,
    joined: domains.length === 0 && latin.length === 1 && latin[0].length >= 5 ? latin[0] : null,
  }
}

const byAlias = (domains: string[]): SchoolTerm => ({ domains, zh: null, words: [], wholeWords: true, joined: null })

function programTerm(text: string): ProgramTerm | null {
  if (hasCjk(text)) return chineseTerm(text)
  const t = englishTerm(text)?.term
  return t ? { ...t, words: significant(t.words) } : null
}

function splitQuery(q: string): SearchPlan['splits'] {
  const out: SearchPlan['splits'] = []
  const add = (school: SchoolTerm, schoolText: string, programText: string) => {
    // 中央大學資工: the 大學 after the short name belongs to the school.
    const program = programTerm(programText.replace(/^大學/, ''))
    if (program && out.length < MAX_SPLITS) out.push({ school, schoolText, program })
  }
  const parts = fold(q).split(/[\s,，、/·・]+/).filter(Boolean)
  // Separate words, in either order: 臺大 資訊, computer science NTU.
  for (let i = 1; i < parts.length; i++) {
    const head = parts.slice(0, i).join(' ')
    const tail = parts.slice(i).join(' ')
    for (const [s, p] of [[head, tail], [tail, head]]) {
      const isAlias = aliasDomains(s).length > 0
      const known = hasCjk(s) || (!hasCjk(p) && englishTerm(p)?.known === true)
      if (isAlias) add(byAlias(aliasDomains(s)), s, p)
      else if (known) add(schoolTerm(s), s, p)
    }
  }
  // Written together: 台大資工, 臺灣大學資訊工程.
  if (hasCjk(q)) {
    const text = compact(q)
    for (const { domains, name, rest } of aliasPrefixes(text)) add(byAlias(domains), name, rest)
    const m = /^(.+?(?:大學|學院))(.+)$/.exec(text)
    if (m) add(schoolTerm(m[1]), m[1], m[2])
  }
  return out
}

/** Turns what was typed into what to look for. Pure: no database, no locale. */
export function planSearch(q: string): SearchPlan {
  const school = schoolTerm(q)
  return {
    school,
    // These short names are schools and nothing else: "BU" must not list every "Business".
    program: school.domains.length > 0 && (!hasCjk(q) || q.endsWith('大')) ? null : programTerm(q),
    splits: splitQuery(q),
  }
}
