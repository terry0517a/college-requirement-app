import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatEntryYear, formatTwd } from '@/lib/format'
import type { SchoolDetail } from '@/lib/queries/school'
import SourceNote from './SourceNote'

/** A Taiwanese school's fee standards: one table per year, the newest open. */
export default function TwTuition({ years, dict, locale }: { years: SchoolDetail['twTuition']; dict: Dictionary; locale: Locale }) {
  const t = dict.school
  const colleges: Record<string, string | undefined> = t.feeColleges
  const table = (y: SchoolDetail['twTuition'][number]) => (
    <table className="w-full max-w-xl text-sm">
      <caption className="sr-only">{`${t.costsTitleTw} ${formatEntryYear(y.year, locale)}`}</caption>
      <thead>
        <tr className="border-b border-line">
          <th scope="col" className="py-2.5 pr-3 text-left font-medium">{t.feeCollege}</th>
          <th scope="col" className="py-2.5 text-right font-medium">{t.feeSemester}</th>
        </tr>
      </thead>
      <tbody>
        {y.fees.map((f) => (
          <tr key={f.college} className="border-b border-line">
            <th scope="row" className="py-2.5 pr-3 text-left font-normal">{colleges[f.college] ?? f.college}</th>
            <td className="py-2.5 text-right whitespace-nowrap tabular-nums">{formatTwd(f.amount, locale)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  const [latest, ...earlier] = years
  const sources = [...new Map(years.map((y) => [y.source.url, y.source])).values()]
  return (
    <>
      <h3 className="font-semibold">{formatEntryYear(latest.year, locale)}</h3>
      {table(latest)}
      {earlier.map((y) => (
        <details key={y.year} className="border-t border-line pt-3">
          <summary className="cursor-pointer font-semibold">{formatEntryYear(y.year, locale)}</summary>
          <div className="pt-3">{table(y)}</div>
        </details>
      ))}
      <p className="text-xs text-subtle">{t.costNoteTw}</p>
      {sources.map((s) => (
        <SourceNote
          key={s.url}
          name={s.name}
          url={s.url}
          fetchedAt={s.fetchedAt}
          locale={locale}
          labels={{ source: dict.common.source, fetched: dict.common.fetchedAt }}
        />
      ))}
    </>
  )
}
