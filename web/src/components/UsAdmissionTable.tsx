import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatPercent, formatRange } from '@/lib/format'
import type { UsAdmission } from '@/lib/queries/school'
import NoData from './NoData'
import SourceNote from './SourceNote'

/** College Board's explanation of test-optional and test-blind. */
const TEST_OPTIONAL_URL = 'https://bigfuture.collegeboard.org/plan-for-college/apply-to-college/what-is-test-optional'

type Year = UsAdmission['years'][number]

const hasScores = (y: Year) =>
  Boolean(y.sat?.rw || y.sat?.math || y.sat?.total || y.act?.composite)

const th = 'px-3 py-2.5 text-left align-bottom font-medium'
const cell = 'text-left font-normal sm:px-3 sm:py-2.5'

/**
 * US school-level admission table (admission rate, SAT/ACT percentiles) plus one SourceNote per distinct source.
 * Below `sm` each year is a small grid with its own labels, so nothing is cut or hidden; the explicit
 * roles keep it a table for screen readers although `display` changes.
 */
export default function UsAdmissionTable({
  us,
  locale,
  dict,
  children,
}: {
  us: UsAdmission
  locale: Locale
  dict: Dictionary
  /** Extra content shown between the table and the source notes. */
  children?: React.ReactNode
}) {
  const t = dict.school
  const labels = { source: dict.common.source, fetched: dict.common.fetchedAt }
  const scores = us.years.some(hasScores)
  const empty = !scores && us.years.every((y) => y.admissionRate === null)
  const columns: { label: string; value: (y: Year) => string }[] = [
    { label: t.admissionRate, value: (y) => formatPercent(y.admissionRate, locale) },
    ...(scores
      ? [
          { label: t.satRw, value: (y: Year) => formatRange(y.sat?.rw ?? null) },
          { label: t.satMath, value: (y: Year) => formatRange(y.sat?.math ?? null) },
          { label: t.satTotal, value: (y: Year) => formatRange(y.sat?.total ?? null) },
          { label: t.act, value: (y: Year) => formatRange(y.act?.composite ?? null) },
        ]
      : []),
  ]
  return (
    <>
      {empty ? (
        <NoData label={dict.common.noData} />
      ) : (
        <table role="table" className="block w-full text-sm sm:table">
          <caption className="block pt-3 pb-2 text-left text-xs text-subtle sm:table-caption">
            <span className={scores ? 'sr-only' : ''}>{scores ? t.usCaption : t.usCaptionRate}</span>
            {scores && <span> {t.percentileNote}</span>}
            <span className="sm:hidden"> · {t.dataYear}{t.dataYearExample}</span>
          </caption>
          <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
            <tr role="row" className="border-b border-line">
              <th role="columnheader" scope="col" className={th}>
                {t.dataYear}{t.dataYearExample}
              </th>
              {columns.map((c) => (
                <th key={c.label} role="columnheader" scope="col" className={th}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block sm:table-row-group">
            {us.years.map((y) => (
              <tr key={y.year} role="row" className="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-line py-3 sm:table-row">
                <th role="rowheader" scope="row" className={cell}>
                  <Small>{t.dataYear}</Small>
                  <span className="font-medium sm:font-normal">{y.year}</span>
                </th>
                {columns.map((c) => (
                  <td key={c.label} role="cell" className={`${cell} whitespace-nowrap tabular-nums`}>
                    <Small>{c.label}</Small>
                    {c.value(y)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!scores && (
        <p className="text-sm text-subtle">
          <span>{t.noTests}</span>{' '}
          <a href={TEST_OPTIONAL_URL} target="_blank" rel="noopener noreferrer" className="underline">
            {t.noTestsLink}
          </a>
        </p>
      )}
      {children}
      {us.sources.map((x) => (
        <SourceNote key={`${x.name}-${x.url}`} name={x.name} url={x.url} fetchedAt={x.fetchedAt} locale={locale} labels={labels} />
      ))}
    </>
  )
}

/** Column name repeated inside the cell on phones; screen readers already get it from the header. */
function Small({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden="true" className="block text-xs whitespace-normal text-subtle sm:hidden">
      {children}
    </span>
  )
}
