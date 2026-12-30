import 'server-only'
import type { PendingQuery, Row } from 'postgres'
import { sql } from '@/db/client'
import type { SchoolTerm } from './parse'
import type { ProgramTerm } from './programs'

// SQL side of the folding in text.ts, plus the match and rank expressions. Rows are aliased
// `i` (institution) and `pr` (program) in every fragment.

const like = (s: string) => s.replace(/[\\%_]/g, '\\$&')

export type Fragment = PendingQuery<Row[]>

const any = (parts: Fragment[]): Fragment =>
  parts.length === 0 ? sql`false::bool` : sql`(${parts.reduce((a, b) => sql`${a} or ${b}`)})`
const all = (parts: Fragment[]): Fragment => sql`(${parts.reduce((a, b) => sql`${a} and ${b}`)})`

// translate() drops characters that have no counterpart, here the space.
const foldZh = (col: Fragment) => sql`translate(lower(normalize(${col}, NFKC)), '臺 ', '台')`
const zhSchool = foldZh(sql`i.name_zh`)
const zhProgram = foldZh(sql`pr.name_zh`)
// Punctuation becomes spaces, so " word" finds the start of a word and " word " a whole one.
const foldEn = (col: Fragment) => sql`(' ' || translate(lower(${col}), $$-,./&()'’:$$, '          ') || ' ')`
const enSchool = foldEn(sql`i.name_en`)
const enProgram = foldEn(sql`pr.name_en`)

const hasWords = (col: Fragment, list: string[], whole: boolean) =>
  all(list.map((w) => sql`${col} like ${`% ${like(w)}${whole ? ' ' : ''}%`}`))

// Scorecard may know a school by a subdomain (web.mit.edu), and adds "#<id>" to a taken domain.
const host = sql`split_part(i.domain, '#', 1)`
const isDomain = (d: string) => sql`(${host} = ${d} or ${host} like ${`%.${like(d)}`})`

export function schoolMatch(t: SchoolTerm): Fragment {
  return any([
    ...t.domains.map(isDomain),
    ...(t.zh ? [sql`${zhSchool} like ${`%${like(t.zh)}%`}`] : []),
    ...(t.words.length > 0 ? [hasWords(enSchool, t.words, t.wholeWords)] : []),
    ...(t.joined ? [sql`replace(${enSchool}, ' ', '') like ${`%${like(t.joined)}%`}`] : []),
  ])
}

/** Lower is better. 0 short name, 1 the exact name, 2 the name starts with it, 5 the rest. */
export function schoolRank(t: SchoolTerm): Fragment {
  const phrase = t.words.join(' ')
  return sql`case
    when ${any(t.domains.map(isDomain))} then 0
    when ${zhSchool} in (${t.zh ?? ''}, ${`國立${t.zh ?? ''}`}) or btrim(${enSchool}) = ${phrase} then 1
    when ${any([
      ...(t.zh ? [sql`${zhSchool} like ${`${like(t.zh)}%`}`, sql`${zhSchool} like ${`國立${like(t.zh)}%`}`] : []),
      ...(phrase ? [sql`${enSchool} like ${` ${like(phrase)}%`}`] : []),
    ])} then 2
    else 5 end`
}

/** Among the schools of one short name: the order of the table, the exact domain first. */
export function aliasOrder(t: SchoolTerm): Fragment {
  if (t.domains.length === 0) return sql`0::int`
  return sql`case ${t.domains
    .map((d, n) => sql`when i.domain = ${d} then ${2 * n}::int when ${isDomain(d)} then ${2 * n + 1}::int`)
    .reduce((a, b) => sql`${a} ${b}`)} else 999 end`
}

/** The programme bears exactly this name; a group suffix such as (自費) or A組 is allowed. */
export function programExact(t: ProgramTerm): Fragment {
  const patterns = t.exact.flatMap((n) => [like(n), `${like(n)}系%`, `${like(n)}學系%`, `${like(n)}學士%`])
  // Never null: sorted "desc", null would come before true.
  return sql`coalesce(${any([
    ...(patterns.length > 0 ? [sql`${zhProgram} like any(${patterns}::text[])`] : []),
    ...(t.words.length > 0 ? [sql`btrim(${enProgram}) = ${t.words.join(' ')}`] : []),
  ])}, false)`
}

// Tens of thousands of US programmes share a few dozen names: compare each name once
// ("offset 0" keeps the planner from comparing every row before removing duplicates).
const hasEnglishName = (list: string[]) => sql`pr.name_en in (
  select n.name_en from (select distinct name_en from program where name_en is not null offset 0) n
  where ${hasWords(foldEn(sql`n.name_en`), list, false)})`

export function programMatch(t: ProgramTerm, atUsSchool = false): Fragment {
  const single = t.words.length === 1 ? t.words[0] : null
  return sql`(pr.code is distinct from 'all' and ${any([
    ...(t.contains.length > 0 ? [sql`${zhProgram} like any(${t.contains.map((c) => `%${like(c)}%`)}::text[])`] : []),
    ...(t.words.length > 0 ? [hasEnglishName(t.words)] : []),
    // Latin words inside Chinese names: 資訊工程學系(APCS組).
    ...(single && /^[a-z0-9]+$/.test(single) ? [sql`${zhProgram} ~ ${`(^|[^a-z0-9])${single}`}`] : []),
    ...(t.fields.length > 0 ? [sql`pr.field_code = any(${t.fields}::text[])`] : []),
    ...(atUsSchool && t.usField ? [sql`(i.country_code = 'US' and pr.field_code = ${t.usField})`] : []),
  ])})`
}
