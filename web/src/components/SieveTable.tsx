import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatEntryYear } from '@/lib/format'
import type { ProgramDetail } from '@/lib/queries/program'
import { isPointScore, twTerms } from '@/lib/tw-terms'
import GlossaryLink from './GlossaryLink'

const th = 'px-3 py-2.5 text-left font-medium'

/**
 * Year x screening step. Below `md` each year is a stacked list of steps, so nothing needs
 * sideways scrolling; the roles keep it a table for screen readers although it is not displayed as one.
 */
export default function SieveTable({ rows, dict, locale }: { rows: ProgramDetail['twSieve']; dict: Dictionary; locale: Locale }) {
  const t = dict.program
  const terms = twTerms(locale)
  // Only the first "minimum level" label links to its explanation.
  const first = rows.flatMap((r) => r.steps).find((s) => !isPointScore(s))
  const orders = [...new Set(rows.flatMap((r) => r.steps.map((s) => s.order)))].sort((a, b) => a - b)
  return (
    <table role="table" className="w-full text-sm max-md:block">
      <caption className="sr-only">{t.sieveHistory}</caption>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row" className="border-b border-line">
          <th role="columnheader" scope="col" className={th}>
            {t.year}
          </th>
          {orders.map((o) => (
            <th key={o} role="columnheader" scope="col" className={`${th} whitespace-nowrap`}>
              {t.step} {o}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((r) => (
          <tr key={r.year} role="row" className="border-b border-line max-md:block max-md:py-3">
            <th role="rowheader" scope="row" className="text-left align-top font-normal max-md:block max-md:pb-1 md:px-3 md:py-2.5">
              <span className="max-md:font-medium">{formatEntryYear(r.year, locale)}</span>
              {r.tiebreak && (
                <span className="block text-xs text-subtle">
                  <GlossaryLink term="tiebreak">{t.tiebreakNote}</GlossaryLink>
                </span>
              )}
            </th>
            {orders.map((o) => {
              const s = r.steps.find((x) => x.order === o)
              if (!s)
                return (
                  <td key={o} role="cell" className="px-3 py-2.5 align-top max-md:hidden">
                    —
                  </td>
                )
              return (
                <td key={o} role="cell" className="align-top max-md:flex max-md:items-baseline max-md:gap-3 max-md:py-1 md:px-3 md:py-2.5">
                  <span aria-hidden="true" className="w-10 shrink-0 text-xs text-subtle md:hidden">
                    {t.step} {o}
                  </span>
                  <span className="min-w-0 max-md:flex-1 md:block">{terms.step(s)}</span>{' '}
                  <span className="text-xs whitespace-nowrap text-subtle md:block">
                    {isPointScore(s) ? t.minPoints : s === first ? <GlossaryLink term="level">{t.minScore}</GlossaryLink> : t.minScore} <span className="text-sm text-ink">{s.min_score ?? '—'}</span>
                  </span>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
