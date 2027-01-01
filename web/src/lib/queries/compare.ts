import 'server-only'
import { sql } from '@/db/client'
import type { SieveStep } from '@/db/types'
import type { CompareSource } from '@/lib/compare-view'
import { countCasesForInstitution, countCasesForPrograms } from './cases'
import { getProgram, toNum } from './program'

type Range = { p25: number; p75: number } | null

export type CompareItem = {
  programId: number
  programNameZh: string | null
  programNameEn: string | null
  /** US only: stands for the school as a whole, not for one field. */
  wholeSchool: boolean
  institution: {
    id: number
    country: 'TW' | 'US'
    nameZh: string | null
    nameEn: string | null
    control: 'public' | 'private' | null
  }
  field: { code: string; nameZh: string; nameEn: string } | null
  requirementSummary:
    | { kind: 'tw_apply'; year: number; sieve: SieveStep[] }
    | { kind: 'tw_tech'; year: number; minScore: number }
    | { kind: 'us_sat'; year: number; satTotal: Range; act: Range }
    | null
  admission:
    | { kind: 'tw_distribution'; series: { year: number; minScore: number | null }[] }
    | { kind: 'us_rate'; series: { year: number; rate: number | null }[] }
    | null
  tuition: { year: number; local: number | null; outOfState: number | null; currency: string } | null
  /** Taiwan: lowest and highest fee per semester over the kinds of college. */
  twTuition: { year: number; min: number; max: number } | null
  topStrengthFields: string[]
  sources: CompareSource[]
  caseCount: number
}

const iso = (d: Date | string) => new Date(d).toISOString()

/** Programs in input order; ids that do not exist are skipped. */
export async function getCompareItems(ids: number[]): Promise<CompareItem[]> {
  const items = await Promise.all(ids.map(getCompareItem))
  return items.filter((i): i is CompareItem => i !== null)
}

async function getCompareItem(id: number): Promise<CompareItem | null> {
  const d = await getProgram(id)
  if (!d) return null
  const instId = d.institution.id

  const [inst] = await sql<{ control: 'public' | 'private' | null }[]>`
    select control from institution where id = ${instId}`
  const [cost] = await sql<
    { year: number; local: number | null; oos: number | null; currency: string }[]
  >`
    select c.year,
      max(c.tuition) filter (where c.residency = 'local')::float8 as local,
      max(c.tuition) filter (where c.residency = 'out_of_state')::float8 as oos,
      max(c.currency) as currency
    from cost c
    where c.institution_id = ${instId} and c.residency in ('local', 'out_of_state')
    group by c.year order by c.year desc limit 1`
  const costSrc = cost
    ? await sql<{ name: string; url: string; fetched_at: Date | string }[]>`
        select s.name, c.source_url as url, max(c.fetched_at) as fetched_at
        from cost c join source s on s.id = c.source_id
        where c.institution_id = ${instId} and c.residency in ('local', 'out_of_state') and c.year = ${cost.year}
        group by s.id, s.name, c.source_url order by s.id, c.source_url`
    : []
  const [twFee] = await sql<{ year: number; min: number; max: number; name: string; url: string; fetched_at: Date | string }[]>`
    select t.year, min(t.amount) as min, max(t.amount) as max, s.name, max(t.source_url) as url, max(t.fetched_at) as fetched_at
    from tuition_standard t join source s on s.id = t.source_id
    where t.institution_id = ${instId}
    group by t.year, s.name order by t.year desc limit 1`
  const strengthRows = await sql<{ name: string }[]>`
    select st.field_name as name
    from strength st
    where st.institution_id = ${instId}
    group by st.field_name order by sum(st.works_count) desc, st.field_name limit 3`
  const [strSrc] = strengthRows.length
    ? await sql<{ name: string; url: string; fetched_at: Date | string }[]>`
        select s.name, x.source_url as url, x.fetched_at
        from strength x join source s on s.id = x.source_id
        where x.institution_id = ${instId} order by x.fetched_at desc, x.id limit 1`
    : []

  let requirementSummary: CompareItem['requirementSummary'] = null
  let admission: CompareItem['admission'] = null
  const provs: CompareSource[] = [{ ...d.program.source, fetchedAt: d.program.fetchedAt, topic: 'program', year: null }]

  if (d.institution.country === 'US') {
    const y = d.us?.years.find((x) => x.sat?.total || x.act?.composite)
    if (y) requirementSummary = { kind: 'us_sat', year: y.year, satTotal: y.sat?.total ?? null, act: y.act?.composite ?? null }
    if (d.us && d.us.years.length) {
      admission = { kind: 'us_rate', series: d.us.years.map((x) => ({ year: x.year, rate: x.admissionRate })) }
      for (const x of d.us.sources) provs.push({ ...x, topic: 'admission', year: null })
      // With several addresses it is not known which one holds the SAT/ACT year.
      if (y && d.us.sources.length === 1) provs.push({ ...d.us.sources[0], topic: 'requirement', year: y.year })
    }
  } else {
    const s = d.twSieve[0]
    if (s) {
      requirementSummary = { kind: 'tw_apply', year: s.year, sieve: s.steps.map((x) => ({ ...x, min_score: toNum(x.min_score) })) }
      provs.push({ ...s.source, fetchedAt: s.fetchedAt, topic: 'requirement', year: s.year })
    }
    const tech = d.twTech.results[0]
    if (!s && tech) {
      requirementSummary = { kind: 'tw_tech', year: tech.year, minScore: tech.minScore }
      provs.push({ ...tech.source, fetchedAt: tech.fetchedAt, topic: 'requirement', year: tech.year })
    }
    if (d.twDistribution.length) {
      admission = { kind: 'tw_distribution', series: d.twDistribution.map((x) => ({ year: x.year, minScore: x.minScore })) }
      for (const x of d.twDistribution) provs.push({ ...x.source, fetchedAt: x.fetchedAt, topic: 'admission', year: x.year })
    }
  }
  for (const r of costSrc) provs.push({ name: r.name, url: r.url, fetchedAt: iso(r.fetched_at), topic: 'tuition', year: cost.year })
  if (twFee) provs.push({ name: twFee.name, url: twFee.url, fetchedAt: iso(twFee.fetched_at), topic: 'tuition', year: twFee.year })
  if (strSrc) provs.push({ name: strSrc.name, url: strSrc.url, fetchedAt: iso(strSrc.fetched_at), topic: 'strengths', year: null })

  // one entry per distinct address and use, keeping the latest fetch time
  const m = new Map<string, CompareSource>()
  for (const p of provs) {
    const k = `${p.name}\n${p.url}\n${p.topic}\n${p.year}`
    const cur = m.get(k)
    if (!cur || p.fetchedAt > cur.fetchedAt) m.set(k, p)
  }

  // US programs are school-level, so they show every case of the school.
  const caseCount =
    d.institution.country === 'US'
      ? await countCasesForInstitution(instId)
      : ((await countCasesForPrograms([d.program.id]))[d.program.id] ?? 0)

  return {
    programId: d.program.id,
    programNameZh: d.program.nameZh,
    programNameEn: d.program.nameEn,
    wholeSchool: d.institution.country === 'US' && d.program.code === 'all',
    institution: {
      id: instId,
      country: d.institution.country,
      nameZh: d.institution.nameZh,
      nameEn: d.institution.nameEn,
      control: inst?.control ?? null,
    },
    field: d.program.field,
    requirementSummary,
    admission,
    tuition: cost ? { year: cost.year, local: cost.local, outOfState: cost.oos, currency: cost.currency } : null,
    twTuition: twFee ? { year: twFee.year, min: twFee.min, max: twFee.max } : null,
    topStrengthFields: strengthRows.map((r) => r.name),
    sources: [...m.values()],
    caseCount,
  }
}
