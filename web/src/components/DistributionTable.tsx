import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatEntryYear, listSep } from '@/lib/format'
import type { ProgramDetail } from '@/lib/queries/program'
import { maxWeightedScore, twTerms } from '@/lib/tw-terms'
import GlossaryLink from './GlossaryLink'

const th = 'px-3 py-2.5 text-left font-medium'
// Below `md` a cell is a "label  value" line of its year's card.
const td = 'align-top max-md:grid max-md:grid-cols-[7rem_minmax(0,1fr)] max-md:gap-3 max-md:py-1 md:px-3 md:py-2.5'

/** UAC placement history: year, lowest admitted score, admitted count, scored subjects with weights. */
export default function DistributionTable({
  rows,
  dict,
  locale,
}: {
  rows: ProgramDetail['twDistribution']
  dict: Dictionary
  locale: Locale
}) {
  const t = dict.program
  const terms = twTerms(locale)
  const label = (text: string) => (
    <span aria-hidden="true" className="text-xs leading-5 text-subtle md:hidden">
      {text}
    </span>
  )
  return (
    <table role="table" className="w-full text-sm max-md:block">
      <caption className="sr-only">{t.distribution}</caption>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row" className="border-b border-line">
          <th role="columnheader" scope="col" className={th}>{t.year}</th>
          <th role="columnheader" scope="col" className={th}>{t.minAdmitScore}</th>
          <th role="columnheader" scope="col" className={th}>{t.admittedCount}</th>
          <th role="columnheader" scope="col" className={th}>{t.subjects}</th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((r) => {
          const max = maxWeightedScore(r.year, r.subjects)
          return (
            <tr key={r.year} role="row" className="border-b border-line max-md:block max-md:py-3">
              <th role="rowheader" scope="row" className="text-left align-top font-normal max-md:block max-md:pb-1 max-md:font-medium md:px-3 md:py-2.5">
                {formatEntryYear(r.year, locale)}
              </th>
              <td role="cell" className={td}>
                {label(t.minAdmitScore)}
                <span>
                  {r.minScore ?? '—'}
                  {r.minScore !== null && max !== null && (
                    <span className="text-xs text-subtle">
                      {' '}
                      <GlossaryLink term="weighted">{t.distFull.replace('{max}', String(max))}</GlossaryLink>
                    </span>
                  )}
                </span>
              </td>
              <td role="cell" className={td}>
                {label(t.admittedCount)}
                <span>{r.admittedCount ?? '—'}</span>
              </td>
              <td role="cell" className={td}>
                {label(t.subjects)}
                <span>
                  {r.subjects.length
                    ? r.subjects.map((s, i) => (
                        <span key={`${s.subject}-${i}`} className="inline-block whitespace-pre-wrap">
                          {`${terms.weight(s.subject)} ×${s.weight}${i < r.subjects.length - 1 ? listSep(locale) : ''}`}
                        </span>
                      ))
                    : '—'}
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
