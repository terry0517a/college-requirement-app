import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { hasLocale, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { hasIgnoredUsFilters, parseExploreParams, toQueryString, type ExploreParams } from '@/lib/explore-params'
import { planSearch } from '@/lib/search/parse'
import { getFields, searchInstitutionsCached } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import ExploreFilters from '@/components/ExploreFilters'
import ExploreEmpty, { NO_FILTERS, WITHOUT, type EmptyReason, type FilterKey } from '@/components/ExploreEmpty'
import InstitutionCard from '@/components/InstitutionCard'
import Pagination from '@/components/Pagination'

export async function generateMetadata({ params }: PageProps<'/[locale]/explore'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const t = (await getDictionary(locale)).explore
  // The bare path: every combination of filters and every page of results is this one page.
  return pageMetadata({ locale, path: '/explore', title: t.title, description: t.metaDescription })
}

export default async function ExplorePage({ params, searchParams }: PageProps<'/[locale]/explore'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <div className="space-y-6">
      <h1 className="page-title">{dict.explore.title}</h1>
      <Suspense fallback={<p className="text-subtle">{dict.explore.loading}</p>}>
        <Results locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const search = (p: ExploreParams, locale: Locale) =>
  searchInstitutionsCached(p.q, p.region, p.field, p.control, p.maxTuition, p.size, p.page, locale)

/** Runs only when nothing was found: which filter is in the way, or which part of the keyword. */
async function whyEmpty(
  params: ExploreParams,
  fields: { code: string; name_zh: string; name_en: string }[],
  locale: Locale,
  dict: Dictionary,
): Promise<EmptyReason> {
  const t = dict.explore
  const field = fields.find((f) => f.code === params.field)
  const sep = locale === 'zh' ? '：' : ': '
  const labels: Record<FilterKey, string | null> = {
    region: params.region === 'all' ? null : dict.region.label + sep + dict.region[params.region],
    field: field ? t.field + sep + (locale === 'zh' ? field.name_zh : field.name_en) : null,
    control: params.control && t.control + sep + t[params.control],
    maxTuition: params.maxTuition === null ? null : t.maxTuition + sep + params.maxTuition.toLocaleString(),
    size: params.size && t.size + sep + t[params.size],
  }
  const active = (Object.keys(labels) as FilterKey[]).filter((k) => labels[k] !== null)
  const count = async (o: Partial<ExploreParams>) => (await search({ ...params, page: 1, ...o }, locale)).total
  const [allFilters, ...totals] = await Promise.all([
    active.length > 0 ? count(NO_FILTERS) : 0,
    ...active.map((k) => count(WITHOUT[k])),
  ])
  const reason: EmptyReason = {
    allFilters,
    filters: active.map((key, i) => ({ key, label: labels[key]!, total: totals[i] })).filter((f) => f.total > 0),
    school: null,
  }
  if (allFilters > 0 || !params.q) return reason
  for (const q of new Set(planSearch(params.q).splits.map((s) => s.schoolText))) {
    const total = await count({ q })
    if (total > 0) return { ...reason, school: { q, total } }
  }
  return reason
}

// The filter form lives inside the boundary too: its defaults come from searchParams.
async function Results({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale
  dict: Dictionary
  searchParams: PageProps<'/[locale]/explore'>['searchParams']
}) {
  const fields = await getFields()
  const raw = await searchParams
  const params = parseExploreParams(raw, fields.map((f) => f.code))
  const { total, page, items } = await search(params, locale)
  return (
    <>
      <ExploreFilters params={params} fields={fields} locale={locale} dict={dict} />
      {/* The form submits to #results. The margin keeps the page at the top when the count is
          already in view, and scrolls just past an unfolded filter panel when it is not. */}
      <div id="results" className="scroll-mt-80 space-y-1 text-sm text-subtle">
        <p>{dict.explore.total.replace('{n}', total.toLocaleString())}</p>
        {hasIgnoredUsFilters(raw) && <p>{dict.explore.usOnlyIgnored}</p>}
      </div>
      {items.length === 0 ? (
        <ExploreEmpty params={params} reason={await whyEmpty(params, fields, locale, dict)} locale={locale} dict={dict} />
      ) : (
        <ul className="grid gap-x-12 md:grid-cols-2">
          {items.map((item) => (
            <InstitutionCard key={item.id} item={item} locale={locale} dict={dict} />
          ))}
        </ul>
      )}
      <Pagination
        params={{ page }}
        total={total}
        dict={dict}
        hrefFor={(n) => {
          const qs = toQueryString(params, { page: n })
          return `/${locale}/explore${qs ? `?${qs}` : ''}`
        }}
      />
    </>
  )
}
