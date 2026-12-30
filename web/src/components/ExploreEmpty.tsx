import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { toQueryString, type ExploreParams } from '@/lib/explore-params'

export type FilterKey = 'region' | 'field' | 'control' | 'maxTuition' | 'size'

/** Why nothing was found. Counts are schools found once that one thing is changed. */
export type EmptyReason = {
  filters: { key: FilterKey; label: string; total: number }[]
  allFilters: number
  school: { q: string; total: number } | null
}

export const WITHOUT: Record<FilterKey, Partial<ExploreParams>> = {
  region: { region: 'all' },
  field: { field: null },
  control: { control: null },
  maxTuition: { maxTuition: null },
  size: { size: null },
}
export const NO_FILTERS: Partial<ExploreParams> = { region: 'all', field: null, control: null, maxTuition: null, size: null }

const link = 'inline-flex min-h-11 items-center underline underline-offset-4 hover:text-brand lg:min-h-9'

export default function ExploreEmpty({
  params,
  reason,
  locale,
  dict,
}: {
  params: ExploreParams
  reason: EmptyReason
  locale: Locale
  dict: Dictionary
}) {
  const t = dict.explore
  const href = (o: Partial<ExploreParams>) => {
    const qs = toQueryString(params, { page: 1, ...o })
    return `/${locale}/explore${qs ? `?${qs}` : ''}`
  }
  const n = (x: number) => x.toLocaleString()
  const blocked = reason.allFilters > 0
  return (
    <div className="space-y-3 border-t border-line pt-5">
      <h2 className="font-semibold break-words">
        {params.q ? t.emptyQuery.replace('{q}', () => params.q!) : t.emptyFilters}
      </h2>
      {blocked && (
        <div className="text-sm">
          <p className="text-subtle">{reason.filters.length > 0 ? t.emptyBlocked : t.emptyBlockedTogether}</p>
          <ul>
            {reason.filters.map((f) => (
              <li key={f.key}>
                <Link href={href(WITHOUT[f.key])} prefetch={false} className={link}>
                  {t.emptyWithout.replace('{filter}', () => f.label).replace('{n}', n(f.total))}
                </Link>
              </li>
            ))}
            {reason.filters.length !== 1 && (
              <li>
                <Link href={href(NO_FILTERS)} prefetch={false} className={link}>
                  {t.emptyClear.replace('{n}', n(reason.allFilters))}
                </Link>
              </li>
            )}
          </ul>
        </div>
      )}
      {reason.school && (
        <p className="text-sm">
          <span className="block text-subtle">{t.emptySchool}</span>
          <Link href={href({ q: reason.school.q })} prefetch={false} className={link}>
            {t.emptySchoolLink.replace('{q}', () => reason.school!.q)}
          </Link>
        </p>
      )}
      {!blocked && (
        <div className="text-sm">
          <p className="text-subtle">{t.emptyTry}</p>
          <ul className="flex flex-wrap gap-x-5">
            {t.emptyExamples.split('|').map((q) => (
              <li key={q}>
                <Link href={href({ ...NO_FILTERS, q })} prefetch={false} className={link}>
                  {q}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
