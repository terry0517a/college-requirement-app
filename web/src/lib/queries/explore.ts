import 'server-only'
import { sql } from '@/db/client'
import type { Locale } from '@/i18n/config'
import { PAGE_SIZE, type ExploreParams } from '../explore-params'
import { planSearch, type SearchPlan } from '../search/parse'
import { aliasOrder, programExact, programMatch, schoolMatch, schoolRank, type Fragment } from '../search/sql'

type Source = { name: string; url: string; fetchedAt: string }

export type ExploreItem = {
  id: number
  country: 'TW' | 'US'
  nameZh: string | null
  nameEn: string | null
  control: 'public' | 'private' | null
  city: string | null
  region: string | null
  programCount: number
  /** Every match, exact names first. */
  matchedPrograms: { id: number; nameZh: string | null; nameEn: string | null }[]
  tuition: {
    year: number
    local: number | null
    outOfState: number | null
    currency: string
    source: { name: string; url: string }
    fetchedAt: string
  } | null
  studentSize: number | null
  /** Where the school and programmes on the card come from. */
  sources: Source[]
}

export type ExploreResult = {
  total: number
  /** The page these items are from: a request past the end gets the last real page. */
  page: number
  items: ExploreItem[]
}

type Matched = { id: number; nameZh: string | null; nameEn: string | null; source: string; url: string; fetchedAt: string }

type Row = {
  id: number
  country_code: 'TW' | 'US'
  name_zh: string | null
  name_en: string | null
  control: 'public' | 'private' | null
  city: string | null
  region: string | null
  program_count: number
  matched: Matched[] | null
  program_source: Source | null
  place_source: Source | null
  t_year: number | null
  t_local: number | null
  t_oos: number | null
  t_currency: string | null
  t_source_name: string | null
  t_source_url: string | null
  t_fetched_at: Date | string | null
  student_size: number | null
  source_name: string
  source_url: string
  fetched_at: Date | string
}

/** What a keyword means in SQL. Rows: `i` institution, `pr` one of its programmes. */
type Keyword = {
  schoolHit: Fragment
  programHit: Fragment
  programExact: Fragment
  schoolRank: Fragment
  order: Fragment
}

function keyword(plan: SearchPlan): Keyword {
  const { school, program } = plan
  return {
    schoolHit: schoolMatch(school),
    programHit: program ? programMatch(program) : sql`false::bool`,
    programExact: program ? programExact(program) : sql`false::bool`,
    schoolRank: schoolRank(school),
    order: aliasOrder(school),
  }
}

/** 台大資工: the school of one part with the programmes of the other. */
function splitKeyword(splits: SearchPlan['splits']): Keyword {
  const or = (parts: Fragment[]) => sql`(${parts.reduce((a, b) => sql`${a} or ${b}`)})`
  return {
    schoolHit: sql`false::bool`,
    programHit: or(splits.map((s) => sql`(${schoolMatch(s.school)} and ${programMatch(s.program, true)})`)),
    programExact: or(splits.map((s) => sql`(${schoolMatch(s.school)} and ${programExact(s.program)})`)),
    schoolRank: sql`null::int`,
    order: aliasOrder(splits[0].school),
  }
}

export async function searchInstitutions(p: ExploreParams, locale: Locale): Promise<ExploreResult> {
  if (!p.q) return run(p, locale, null)
  const plan = planSearch(p.q)
  const whole = await run(p, locale, keyword(plan))
  if (whole.total > 0 || plan.splits.length === 0) return whole
  return run(p, locale, splitKeyword(plan.splits))
}

async function run(p: ExploreParams, locale: Locale, k: Keyword | null): Promise<ExploreResult> {
  const inField = p.field ? sql`and pr.field_code = ${p.field}` : sql``
  const inRegion = p.region === 'all' ? sql`` : sql`and i.country_code = ${p.region === 'tw' ? 'TW' : 'US'}`
  const showMatches = k !== null || p.field !== null
  // A school found by name still needs a programme in the chosen field; a programme found by
  // name has to be in that field itself.
  const hit = k
    ? sql`and ((${k.schoolHit} ${p.field ? sql`and exists (select 1 from program pr where pr.institution_id = i.id ${inField})` : sql``})
        or h.institution_id is not null)`
    : p.field
      ? sql`and exists (select 1 from program pr where pr.institution_id = i.id ${inField})`
      : sql``
  // Programme names are compared once, here, and not again for every school and every sort key.
  const withHits = k
    ? sql`with h as materialized (
        select pr.institution_id, array_agg(pr.id) as ids, bool_or(${k.programExact}) as exact
        from program pr join institution i on i.id = pr.institution_id
        where ${k.programHit} ${inField} ${inRegion} group by pr.institution_id)`
    : sql``
  const joinHits = k ? sql`left join h on h.institution_id = i.id` : sql``
  const matches = k
    ? sql`and (pr.id = any(h.ids) ${p.field ? sql`or ${k.schoolHit}` : sql``}) ${inField}`
    : inField

  const where = sql`
    exists (select 1 from program x where x.institution_id = i.id)
    ${inRegion}
    ${p.control ? sql`and i.control = ${p.control}` : sql``}
    ${hit}
    ${p.maxTuition ? sql`and i.country_code = 'US' and t.tuition is not null and t.tuition <= ${p.maxTuition}` : sql``}
    ${
      p.size === 'small'
        ? sql`and st.student_size < 5000`
        : p.size === 'medium'
          ? sql`and st.student_size between 5000 and 15000`
          : p.size === 'large'
            ? sql`and st.student_size > 15000`
            : sql``
    }`

  // Latest cost year (out_of_state preferred over local for filtering) and latest stat row.
  const joins = sql`
    from institution i
    join source s on s.id = i.source_id
    left join lateral (
      select c.year,
             max(c.tuition) filter (where c.residency = 'local')::float8 as local,
             max(c.tuition) filter (where c.residency = 'out_of_state')::float8 as oos,
             coalesce(
               max(c.tuition) filter (where c.residency = 'out_of_state'),
               max(c.tuition) filter (where c.residency = 'local'))::float8 as tuition,
             max(c.currency) as currency,
             (array_agg(cs.name order by (c.residency = 'out_of_state') desc))[1] as source_name,
             (array_agg(c.source_url order by (c.residency = 'out_of_state') desc))[1] as source_url,
             (array_agg(c.fetched_at order by (c.residency = 'out_of_state') desc))[1] as fetched_at
      from cost c
      join source cs on cs.id = c.source_id
      where c.institution_id = i.id and c.residency in ('local', 'out_of_state')
        and c.year = (select max(c2.year) from cost c2
                      where c2.institution_id = i.id and c2.residency in ('local', 'out_of_state'))
      group by c.year
    ) t on true
    left join lateral (
      select s2.student_size from institution_stat s2
      where s2.institution_id = i.id order by s2.year desc limit 1
    ) st on true`

  const name = locale === 'zh' ? sql`coalesce(i.name_zh, i.name_en)` : sql`coalesce(i.name_en, i.name_zh)`

  // Best first: short name, exact school name, name start, exact programme, then the rest.
  const relevance = k
    ? sql`least(
        case when ${k.schoolHit} then ${k.schoolRank} end,
        case when h.exact then 4 else 6 end), ${k.order},`
    : sql``
  const matchOrder = k
    ? sql`${k.programExact} desc, length(coalesce(pr.name_zh, pr.name_en)), pr.id`
    : sql`pr.id`

  const page = (n: number) => sql<Row[]>`
      ${withHits}
      select i.id, i.country_code, i.name_zh, i.name_en, i.control, i.city, i.region,
             (select count(*)::int from program x where x.institution_id = i.id) as program_count,
             ${
               showMatches
                 ? sql`(select coalesce(json_agg(m), '[]'::json) from (
                     select pr.id, pr.name_zh as "nameZh", pr.name_en as "nameEn",
                            ps.name as source, pr.source_url as url, pr.fetched_at as "fetchedAt"
                     from program pr join source ps on ps.id = pr.source_id
                     where pr.institution_id = i.id ${matches}
                     order by ${matchOrder}) m)`
                 : sql`null`
             } as matched,
             (select json_build_object('name', ps.name, 'url', pr.source_url, 'fetchedAt', pr.fetched_at)
              from program pr join source ps on ps.id = pr.source_id
              where pr.institution_id = i.id order by pr.fetched_at desc, pr.id limit 1) as program_source,
             t.year as t_year, t.local as t_local, t.oos as t_oos, t.currency as t_currency,
             t.source_name as t_source_name, t.source_url as t_source_url, t.fetched_at as t_fetched_at,
             st.student_size,
             (select json_build_object('name', ls.name, 'url', i.place_source_url, 'fetchedAt', i.place_fetched_at)
              from source ls where ls.id = i.place_source_id and i.city is not null) as place_source,
             s.name as source_name, i.source_url, i.fetched_at
      ${joins} ${joinHits}
      where ${where}
      order by ${relevance} i.country_code, ${name}, i.id
      limit ${PAGE_SIZE} offset ${(n - 1) * PAGE_SIZE}`

  const [countRows, asked] = await Promise.all([
    sql<{ n: number }[]>`${withHits} select count(*)::int as n
      ${p.maxTuition || p.size ? joins : sql`from institution i`} ${joinHits} where ${where}`,
    page(p.page),
  ])
  const total = countRows[0]?.n ?? 0
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const rows = p.page > lastPage && total > 0 ? await page(lastPage) : asked

  return {
    total,
    page: Math.min(p.page, lastPage),
    items: rows.map((r) => ({
      id: r.id,
      country: r.country_code,
      nameZh: r.name_zh,
      nameEn: r.name_en,
      control: r.control,
      city: r.city,
      region: r.region,
      programCount: r.program_count,
      matchedPrograms: (r.matched ?? []).map(({ id, nameZh, nameEn }) => ({ id, nameZh, nameEn })),
      tuition:
        r.t_year === null
          ? null
          : {
              year: r.t_year,
              local: r.t_local,
              outOfState: r.t_oos,
              currency: r.t_currency ?? 'USD',
              source: { name: r.t_source_name ?? '', url: r.t_source_url ?? '' },
              fetchedAt: new Date(r.t_fetched_at ?? r.fetched_at).toISOString(),
            },
      studentSize: r.student_size,
      sources: cardSources(r),
    })),
  }
}

/** Taiwanese names, public/private and programmes come from the admission bodies even when the
 *  school row itself was first created from the domain list, so the programmes' source is named. */
function cardSources(r: Row): Source[] {
  const iso = (d: Date | string) => new Date(d).toISOString()
  if (r.country_code === 'US') return [{ name: r.source_name, url: r.source_url, fetchedAt: iso(r.fetched_at) }]
  const list = r.matched?.length
    ? r.matched.map((m) => ({ name: m.source, url: m.url, fetchedAt: m.fetchedAt }))
    : r.program_source
      ? [r.program_source]
      : []
  if (r.place_source) list.push(r.place_source)
  const byName = new Map<string, Source>()
  for (const x of list) if (!byName.has(x.name)) byName.set(x.name, { ...x, fetchedAt: iso(x.fetchedAt) })
  return [...byName.values()]
}
