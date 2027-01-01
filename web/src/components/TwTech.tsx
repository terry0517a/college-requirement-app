import type { TwTechRequirement } from '@/db/types'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatEntryYear, formatTwd, listSep as sep } from '@/lib/format'
import type { ProgramDetail } from '@/lib/queries/program'
import { inSubjectOrder, twTerms } from '@/lib/tw-terms'

/** One year's rules of 四技申請入學. */
export function TechRules({ requirement: r, dict, locale }: { requirement: TwTechRequirement; dict: Dictionary; locale: Locale }) {
  const t = dict.program
  const terms = twTerms(locale)
  const weights = inSubjectOrder(Object.entries(r.weights))
  const share = (pct: number | null) => (pct === null ? '' : ` ${pct}%`)
  const parts = [...(r.gsat_pct !== null ? [`${t.techGsat}${share(r.gsat_pct)}`] : []), ...r.items.map((i) => `${i.name}${share(i.pct)}`)]
  const row = (label: string, value: React.ReactNode) => (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className="break-words [overflow-wrap:anywhere]">{value}</dd>
    </>
  )
  return (
    <>
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
        {row(t.techCode, r.code)}
        {r.quota !== null && row(t.quota, r.quota)}
        {r.gender && row(t.gender, r.gender)}
        {weights.length > 0 && row(t.gsatWeights, weights.map(([k, v]) => `${terms.subject(k)} ×${v}`).join(sep(locale)))}
        {r.interviews !== null && row(t.expectedCandidates, r.interviews)}
        {parts.length > 0 && row(t.techTotal, parts.join(sep(locale)))}
        {r.tiebreak.length > 0 && row(t.tiebreakOrder, r.tiebreak.join(' > '))}
        {r.fee !== null && row(t.techFee, formatTwd(r.fee, locale))}
      </dl>
      {locale === 'en' && (r.items.length > 0 || r.tiebreak.length > 0) && <p className="text-xs text-subtle">{t.quoted}</p>}
    </>
  )
}

/** First-stage minimums of 四技申請入學 by year: a weighted average of GSAT levels, out of 100. */
export function TechResults({ rows, dict, locale }: { rows: ProgramDetail['twTech']['results']; dict: Dictionary; locale: Locale }) {
  const t = dict.program
  const terms = twTerms(locale)
  const th = 'py-2.5 pr-3 text-left font-medium sm:px-3'
  const td = 'py-2.5 pr-3 align-top sm:px-3'
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{t.techResults}</caption>
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className={th}>{t.year}</th>
          <th scope="col" className={th}>{t.techMin}</th>
          <th scope="col" className={th}>{t.subjects}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.year} className="border-b border-line">
            <th scope="row" className={`${td} text-left font-normal`}>{formatEntryYear(r.year, locale)}</th>
            <td className={`${td} tabular-nums`}>
              {r.minScore}
              {r.apcs && (
                <span className="block text-xs text-subtle">
                  {t.techApcs
                    .replace('{level}', String(r.apcs.level))
                    .replace('{score}', r.apcs.score === null ? '—' : String(r.apcs.score))}
                </span>
              )}
            </td>
            <td className={td}>
              {r.subjects.length ? r.subjects.map((s) => `${terms.subject(s.subject)} ×${s.weight}`).join(sep(locale)) : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
