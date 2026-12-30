import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatDate, formatMoney } from '@/lib/format'
import { displayName } from '@/lib/names'
import type { ExploreItem } from '@/lib/queries/explore'
import FitSummary from './FitSummary'
import SourceNote from './SourceNote'

const SHOWN = 3

function ProgramLinks({ programs, locale }: { programs: ExploreItem['matchedPrograms']; locale: Locale }) {
  return (
    <ul className="flex flex-wrap gap-x-4 lg:gap-y-1">
      {programs.map((p) => (
        <li key={p.id} className="min-w-0">
          <Link
            href={`/${locale}/programs/${p.id}`}
            prefetch={false}
            className="flex min-h-11 items-center [overflow-wrap:anywhere] text-brand hover:underline lg:min-h-0"
          >
            {displayName(locale, p.nameZh, p.nameEn)}
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default function InstitutionCard({
  item,
  locale,
  dict,
}: {
  item: ExploreItem
  locale: Locale
  dict: Dictionary
}) {
  const main = displayName(locale, item.nameZh, item.nameEn)
  const otherRaw = locale === 'zh' ? item.nameEn : item.nameZh
  const other = otherRaw && otherRaw !== main ? otherRaw : null
  const t = dict.explore
  const tu = item.tuition
  const tuitionValue = tu ? (tu.outOfState ?? tu.local) : null
  const labels = { source: dict.common.source, fetched: t.retrieved }
  // The tuition source gets its own line only when it differs from the school's.
  const showTuitionSource =
    tu &&
    tuitionValue !== null &&
    !item.sources.some(
      (x) => x.name === tu.source.name && formatDate(x.fetchedAt, locale) === formatDate(tu.fetchedAt, locale),
    )
  const matched = item.matchedPrograms
  const place = item.country === 'US' ? [item.city, item.region].filter(Boolean).join(', ') : ''
  return (
    <li className="flex flex-col border-t border-line py-5">
      <p className="kicker mb-1.5">
        {[item.country === 'TW' ? t.countryTW : t.countryUS, item.control ? t[item.control] : null].filter(Boolean).join('・')}
      </p>
      <h2 className="text-lg leading-snug font-semibold break-words">
        <Link href={`/${locale}/schools/${item.id}`} prefetch={false} className="-my-2 block py-2 underline-offset-4 hover:text-brand hover:underline">
          {main}
        </Link>
      </h2>
      {other && <p className="text-sm text-subtle break-words">{other}</p>}
      <FitSummary instId={item.id} country={item.country} labels={dict.fit} />
      {place && <p className="mt-1 text-sm text-subtle">{place}</p>}
      {/* Tuition and size exist for US schools only. */}
      {item.country === 'US' && (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm [&_dd]:[overflow-wrap:anywhere]">
          <dt className="text-subtle">{t.tuition}</dt>
          <dd>
            {tuitionValue !== null && tu ? formatMoney(tuitionValue, tu.currency, locale) : dict.common.noData}
            {tu && tuitionValue !== null && (
              <span className="block text-xs text-subtle">{t.tuitionUsEstimate.replace('{year}', String(tu.year))}</span>
            )}
            {showTuitionSource && (
              <SourceNote name={tu.source.name} url={tu.source.url} fetchedAt={tu.fetchedAt} locale={locale} labels={labels} />
            )}
          </dd>
          {item.studentSize !== null && (
            <>
              <dt className="text-subtle">{t.students}</dt>
              <dd>{item.studentSize.toLocaleString(locale === 'zh' ? 'zh-TW' : 'en-US')}</dd>
            </>
          )}
        </dl>
      )}
      {matched.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="text-subtle lg:mb-1">{t.matchedPrograms}</p>
          <ProgramLinks programs={matched.slice(0, SHOWN)} locale={locale} />
          {matched.length > SHOWN && (
            <details className="lg:mt-1">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center text-subtle underline underline-offset-4 hover:text-ink lg:min-h-0 [&::-webkit-details-marker]:hidden">
                {t.showAllMatches.replace('{n}', String(matched.length))}
              </summary>
              <div className="lg:mt-1">
                <ProgramLinks programs={matched.slice(SHOWN)} locale={locale} />
              </div>
            </details>
          )}
        </div>
      )}
      <div className="mt-auto pt-3">
        {item.sources.map((x) => (
          <SourceNote key={x.name} name={x.name} url={x.url} fetchedAt={x.fetchedAt} locale={locale} labels={labels} />
        ))}
      </div>
    </li>
  )
}
