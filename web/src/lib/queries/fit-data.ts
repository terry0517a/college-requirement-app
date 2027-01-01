import 'server-only'
import { sql } from '@/db/client'
import type { SieveStep, TwApplyRequirement, UacSubject } from '@/db/types'
import { actToSat } from '@/lib/fit/convert'
import { parseReviewItems, reviewShare } from '@/lib/fit/review'
import type { FitData, FitInstitution, FitProgram, Prov } from '@/lib/fit/types'
import { otherScreens, skillTests, thresholdEntries } from '@/lib/tw-terms'
import { toNum } from './program'

const iso = (d: Date | string) => new Date(d).toISOString()

type ProvRow = { source_name: string; source_url: string; fetched_at: Date | string }
const prov = (r: ProvRow): Prov => ({ name: r.source_name, url: r.source_url, fetchedAt: iso(r.fetched_at) })

export async function getFitData(country: 'TW' | 'US'): Promise<FitData> {
  const insts = await sql<{ id: number; name_zh: string | null; name_en: string | null; region: string | null }[]>`
    select i.id, i.name_zh, i.name_en, i.region from institution i
    where i.country_code = ${country} and exists (select 1 from program p where p.institution_id = i.id)
    order by i.id`

  const strengthRows = await sql<{ institution_id: number; field_name: string }[]>`
    select institution_id, field_name from (
      select st.institution_id, st.field_name,
             row_number() over (partition by st.institution_id order by sum(st.works_count) desc, st.field_name) as rn
      from strength st join institution i on i.id = st.institution_id
      where i.country_code = ${country}
      group by st.institution_id, st.field_name) x
    where rn <= 3 order by institution_id, rn`
  const strengths = new Map<number, string[]>()
  for (const r of strengthRows) strengths.set(r.institution_id, [...(strengths.get(r.institution_id) ?? []), r.field_name])

  const progRows = await sql<
    { id: number; institution_id: number; name_zh: string | null; name_en: string | null; field_code: string | null; code: string | null }[]
  >`
    select p.id, p.institution_id, p.name_zh, p.name_en, p.field_code, p.code
    from program p join institution i on i.id = p.institution_id
    where i.country_code = ${country} order by p.id`

  const satMap = new Map<number, FitInstitution['sat']>()
  const tuitionMap = new Map<number, FitInstitution['tuition']>()
  const sieveMap = new Map<number, NonNullable<FitProgram['tw']>['sieve']>()
  const thrMap = new Map<number, NonNullable<FitProgram['tw']>['thresholds']>()
  const reviewMap = new Map<number, NonNullable<FitProgram['tw']>['review']>()
  const techMap = new Map<number, NonNullable<FitProgram['tw']>['tech']>()

  if (country === 'US') {
    type Range = { p25: number; p75: number }
    const ranges = await sql<(ProvRow & { institution_id: number; year: number; sat: Range | null; act: Range | null })[]>`
      select distinct on (p.institution_id, r.year) p.institution_id, r.year,
             r.requirement->'sat'->'total' as sat, r.requirement->'act'->'composite' as act,
             s.name as source_name, r.source_url, r.fetched_at
      from admission_requirement r
      join program p on p.id = r.program_id and p.code = 'all'
      join institution i on i.id = p.institution_id and i.country_code = 'US'
      join source s on s.id = r.source_id
      where r.pathway = 'us_freshman'
      order by p.institution_id, r.year desc, r.fetched_at desc, r.id desc`
    const whole = (x: Range | null): Range | null => (x && x.p25 !== null && x.p75 !== null ? { p25: Number(x.p25), p75: Number(x.p75) } : null)
    const mean = (xs: number[]) => xs.reduce((m, x) => m + x, 0) / xs.length
    const by = new Map<number, (typeof ranges)[number][]>()
    for (const r of ranges) by.set(r.institution_id, [...(by.get(r.institution_id) ?? []), r])
    for (const [id, rs] of by) {
      // The latest three years that have a range; ACT only for a school that publishes no SAT at all.
      const latest = (k: 'sat' | 'act') => rs.flatMap((r) => (whole(r[k]) ? [{ r, ...whole(r[k])! }] : [])).slice(0, 3)
      const sat = latest('sat')
      if (sat.length > 0) {
        satMap.set(id, { p25: mean(sat.map((x) => x.p25)), p75: mean(sat.map((x) => x.p75)), years: sat.map((x) => x.r.year), source: prov(sat[0].r) })
        continue
      }
      const act = latest('act').flatMap((x) => {
        const [lo, hi] = [actToSat(x.p25), actToSat(x.p75)]
        return lo === null || hi === null ? [] : [{ ...x, lo, hi }]
      })
      if (act.length > 0)
        satMap.set(id, {
          p25: mean(act.map((x) => x.lo)), p75: mean(act.map((x) => x.hi)), years: act.map((x) => x.r.year), source: prov(act[0].r),
          act: { p25: mean(act.map((x) => x.p25)), p75: mean(act.map((x) => x.p75)) },
        })
    }
    const costs = await sql<{ institution_id: number; year: number; local: number | null; oos: number | null; currency: string }[]>`
      select distinct on (c.institution_id) c.institution_id, c.year,
        max(c.tuition) filter (where c.residency = 'local')::float8 as local,
        max(c.tuition) filter (where c.residency = 'out_of_state')::float8 as oos,
        max(c.currency) as currency
      from cost c join institution i on i.id = c.institution_id and i.country_code = 'US'
      where c.residency in ('local', 'out_of_state')
      group by c.institution_id, c.year
      order by c.institution_id, c.year desc`
    for (const c of costs) tuitionMap.set(c.institution_id, { year: c.year, local: c.local, outOfState: c.oos, currency: c.currency })
  } else {
    const sieves = await sql<(ProvRow & { program_id: number; year: number; sieve: SieveStep[] })[]>`
      select distinct on (a.program_id) a.program_id, a.year, a.sieve, s.name as source_name, a.source_url, a.fetched_at
      from admission_stat a join source s on s.id = a.source_id
      where a.pathway = 'tw_apply' and a.sieve is not null and jsonb_array_length(a.sieve) > 0
      order by a.program_id, a.year desc, a.fetched_at desc, a.id desc`
    for (const r of sieves) {
      sieveMap.set(r.program_id, {
        year: r.year,
        steps: r.sieve.map((s) => ({ label: s.label, subjects: s.subjects.length > 0 ? s.subjects : (skillTests(s) ?? []), min: toNum(s.min_score) })),
        source: prov(r),
      })
    }
    const reqs = await sql<(ProvRow & { program_id: number; year: number; requirement: TwApplyRequirement })[]>`
      select distinct on (r.program_id) r.program_id, r.year, r.requirement, s.name as source_name, r.source_url, r.fetched_at
      from admission_requirement r join source s on s.id = r.source_id
      where r.pathway = 'tw_apply'
      order by r.program_id, r.year desc, r.fetched_at desc, r.id desc`
    for (const r of reqs) {
      // A standard set on several subjects together comes along under its own label, and so does
      // a screen on an APCS level or a skills test (by name only): the fit cannot check these,
      // and must say so instead of grading as if they were not there.
      const values: Record<string, string> = Object.fromEntries(thresholdEntries(r.requirement))
      for (const screen of otherScreens(r.requirement)) values[screen] = '—'
      if (Object.keys(values).length) thrMap.set(r.program_id, { year: r.year, values, source: prov(r) })
      const codes = parseReviewItems(r.requirement.stage2?.review_items)?.flatMap((g) => g.codes).join('')
      if (codes) reviewMap.set(r.program_id, { year: r.year, codes, pct: reviewShare(r.requirement.stage2?.items), source: prov(r) })
    }
    const techs = await sql<(ProvRow & { program_id: number; year: number; min: number; subjects: UacSubject[] })[]>`
      select distinct on (a.program_id) a.program_id, a.year, a.min_score::float8 as min, a.subjects,
             s.name as source_name, a.source_url, a.fetched_at
      from admission_stat a join source s on s.id = a.source_id
      where a.pathway = 'tw_tech' and a.min_score is not null
      order by a.program_id, a.year desc, a.fetched_at desc, a.id desc`
    for (const r of techs) {
      const weights = Object.fromEntries(r.subjects.map((s) => [s.subject, s.weight]))
      techMap.set(r.program_id, { year: r.year, weights, min: r.min, source: prov(r) })
    }
  }

  const institutions: FitInstitution[] = insts.map((i) => ({
    id: i.id,
    country,
    nameZh: i.name_zh,
    nameEn: i.name_en,
    region: i.region,
    tuition: tuitionMap.get(i.id) ?? null,
    strengthFields: strengths.get(i.id) ?? [],
    sat: satMap.get(i.id) ?? null,
  }))
  const programs: FitProgram[] = progRows.map((p) => {
    const sieve = sieveMap.get(p.id) ?? null
    const thresholds = thrMap.get(p.id) ?? null
    const tech = techMap.get(p.id) ?? null
    const review = reviewMap.get(p.id)
    return {
      id: p.id,
      instId: p.institution_id,
      nameZh: p.name_zh,
      nameEn: p.name_en,
      field: p.field_code,
      code: p.code,
      tw: sieve || thresholds || tech || review ? { sieve, thresholds, ...(tech ? { tech } : {}), ...(review ? { review } : {}) } : null,
    }
  })
  return { institutions, programs }
}
