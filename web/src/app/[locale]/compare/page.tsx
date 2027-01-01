import type { Metadata } from 'next'
import Link from 'next/link'
import { Fragment, Suspense } from 'react'
import { notFound } from 'next/navigation'
import { hasLocale, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { parseCompareIds } from '@/lib/compare-params'
import { getCompareItemsCached } from '@/lib/data'
import { formatDate, formatEntryYear, formatMoney, formatPercent, formatRange, formatTwd, listSep } from '@/lib/format'
import { displayName } from '@/lib/names'
import { strengthFieldLabel } from '@/lib/strength-labels'
import { groupSources, stepSubjects, type SourceGroup } from '@/lib/compare-view'
import type { CompareItem } from '@/lib/queries/compare'
import { safeHttpUrl } from '@/lib/url'
import { pageMetadata } from '@/lib/seo'
import { CompareClear, CompareListSync, CompareRemove } from '@/components/CompareActions'
import CompareFit from '@/components/CompareFit'
import CompareRedirect from '@/components/CompareRedirect'
import CompareScroller from '@/components/CompareScroller'

export async function generateMetadata({ params }: PageProps<'/[locale]/compare'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  // Not indexed: every combination of ids is its own address.
  return pageMetadata({ locale, path: '/compare', title: dict.compare.title, description: dict.home.featCompareDesc, index: false })
}

export default async function ComparePage({ params, searchParams }: PageProps<'/[locale]/compare'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <div className="min-w-0 space-y-6">
      <h1 className="page-title">{dict.compare.title}</h1>
      <Suspense fallback={<p className="text-subtle">{dict.compare.loading}</p>}>
        <Results locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Results({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale
  dict: Dictionary
  searchParams: PageProps<'/[locale]/compare'>['searchParams']
}) {
  const raw = (await searchParams).ids
  const ids = parseCompareIds(raw)
  const items = ids.length ? await getCompareItemsCached(ids.join(',')) : []
  if (items.length < 2) {
    return (
      <div className="space-y-3">
        {/* "?ids=" is a comparison just cleared: only the bare address opens the stored list */}
        {raw === undefined ? <CompareRedirect locale={locale} /> : <CompareListSync ids={ids} />}
        <p>{dict.compare.needTwo}</p>
        <Link href={`/${locale}/explore`} prefetch={false} className="text-brand underline">
          {dict.compare.backToExplore}
        </Link>
      </div>
    )
  }
  return <CompareTable items={items} locale={locale} dict={dict} />
}

function Dash() {
  return <span className="text-subtle">—</span>
}

/** A value that must not be split over two lines. */
function Whole({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>
}

function CompareTable({ items, locale, dict }: { items: CompareItem[]; locale: Locale; dict: Dictionary }) {
  const t = dict.compare
  const sep = locale === 'zh' ? '：' : ': '
  const ids = items.map((i) => i.programId)
  const schoolName = (i: CompareItem) => displayName(locale, i.institution.nameZh, i.institution.nameEn)
  // The entry for a whole US school is headed by the school's name.
  const title = (i: CompareItem) => (i.wholeSchool ? schoolName(i) : displayName(locale, i.programNameZh, i.programNameEn))
  const subjectNames = locale === 'zh' ? undefined : dict.cases.subjects
  const topicLabel: Record<SourceGroup['topics'][number]['topic'], string> = {
    requirement: t.requirement,
    admission: t.admission,
    tuition: t.tuition,
    strengths: t.strengths,
  }
  const pad = 'px-1.5 sm:px-3'
  const rowHead = `sticky left-0 z-10 bg-page text-left align-top text-xs font-medium break-words sm:text-sm ${pad}`
  const cell = `align-top break-words ${pad}`
  const line = 'border-b border-line py-2'

  const rows: { label: string; render: (i: CompareItem) => React.ReactNode }[] = [
    {
      label: t.school,
      render: (i) =>
        i.wholeSchool ? (
          t.wholeSchool
        ) : (
          <Link href={`/${locale}/schools/${i.institution.id}`} prefetch={false} className="text-brand hover:underline">
            {schoolName(i)}
          </Link>
        ),
    },
    { label: t.country, render: (i) => (i.institution.country === 'TW' ? t.tw : t.us) },
    { label: t.control, render: (i) => (i.institution.control ? dict.explore[i.institution.control] : <Dash />) },
    { label: t.field, render: (i) => (i.field ? displayName(locale, i.field.nameZh, i.field.nameEn) : <Dash />) },
    {
      label: dict.fit.yourFit,
      render: (i) => (
        <CompareFit programId={i.programId} country={i.institution.country} labels={dict.fit} prompt={t.fitPrompt} locale={locale} />
      ),
    },
    {
      label: t.requirement,
      render: (i) => {
        const r = i.requirementSummary
        if (!r) return i.institution.country === 'US' ? <span className="text-subtle">{t.noTestScores}</span> : <Dash />
        if (r.kind === 'tw_apply') {
          if (r.sieve.length === 0) return <Dash />
          return (
            <>
              <p className="text-xs text-subtle">
                {formatEntryYear(r.year, locale)}
                {dict.fit.summarySep}
                {dict.program.blockSieve}
              </p>
              <ul className="space-y-1">
                {r.sieve.map((s) => (
                  <li key={s.order}>
                    {t.sieveStep.replace('{order}', String(s.order)).replace('{subjects}', () => stepSubjects(s, subjectNames))}
                    <Whole>{t.sieveMin.replace('{score}', String(s.min_score ?? '—'))}</Whole>
                  </li>
                ))}
              </ul>
            </>
          )
        }
        if (r.kind === 'tw_tech') {
          return (
            <>
              <p className="text-xs text-subtle">
                {formatEntryYear(r.year, locale)}
                {dict.fit.summarySep}
                {dict.program.blockTech}
              </p>
              <p>
                {dict.program.techMin}
                {sep}
                <Whole>{r.minScore}</Whole>
              </p>
            </>
          )
        }
        return (
          <>
            <p className="text-xs text-subtle">{r.year}</p>
            <p>
              {t.satTotal}
              {sep}
              <Whole>{r.satTotal ? formatRange(r.satTotal) : t.notReported}</Whole>
            </p>
            <p>
              {t.act}
              {sep}
              <Whole>{r.act ? formatRange(r.act) : t.notReported}</Whole>
            </p>
          </>
        )
      },
    },
    {
      label: t.admission,
      render: (i) => {
        const a = i.admission
        if (!a || a.series.length === 0) return <Dash />
        return (
          <ul className="space-y-1">
            {a.kind === 'tw_distribution'
              ? a.series.map((s) => (
                  <li key={s.year}>
                    {t.minScoreYear.replace('{year}', String(s.year)).replace('{score}', s.minScore === null ? '—' : String(s.minScore))}
                  </li>
                ))
              : a.series.map((s) => (
                  <li key={s.year}>
                    {t.rateYear.replace('{year}', String(s.year)).replace('{rate}', formatPercent(s.rate, locale))}
                  </li>
                ))}
          </ul>
        )
      },
    },
    {
      label: t.tuition,
      render: (i) => {
        const f = i.twTuition
        if (f) {
          return (
            <>
              <p className="text-xs text-subtle">{t.tuitionSemester.replace('{year}', formatEntryYear(f.year, locale))}</p>
              <p>
                {/* may break after 新臺幣: two columns on a small phone are narrower than the whole amount */}
                {formatTwd(f.min, locale)}
                {f.max > f.min && ` – ${formatTwd(f.max, locale)}`}
              </p>
            </>
          )
        }
        const c = i.tuition
        if (!c || (c.local === null && c.outOfState === null)) return <Dash />
        return (
          <>
            <p className="text-xs text-subtle">{t.tuitionYear.replace('{year}', String(c.year))}</p>
            <p>
              {t.local}
              {sep}
              <Whole>{formatMoney(c.local, c.currency, locale)}</Whole>
            </p>
            <p>
              {t.outOfState}
              {sep}
              <Whole>{formatMoney(c.outOfState, c.currency, locale)}</Whole>
            </p>
          </>
        )
      },
    },
    {
      label: t.strengths,
      render: (i) =>
        i.topStrengthFields.length ? (
          i.topStrengthFields.map((n) => strengthFieldLabel(n, locale)).join(listSep(locale))
        ) : (
          <Dash />
        ),
    },
    {
      label: dict.cases.caseCount,
      render: (i) => (
        <Link
          href={`/${locale}/cases?school=${i.institution.id}${i.institution.country === 'TW' ? `&program=${i.programId}` : ''}`}
          prefetch={false}
          className="text-brand hover:underline"
        >
          {i.caseCount}
        </Link>
      ),
    },
    {
      label: t.sources,
      render: (i) => (
        <ul className="space-y-2 text-xs text-subtle">
          {groupSources(i.sources).map((g) => (
            <li key={g.name}>
              <SourceLink url={g.url}>{g.name}</SourceLink>
              {g.topics.map((x) => (
                <p key={x.topic}>
                  {x.links.some((l) => l.year !== null) && `${topicLabel[x.topic]}${sep}`}
                  {x.links.map((l, n) => (
                    <Fragment key={`${l.url}\n${l.year}`}>
                      {n > 0 && listSep(locale)}
                      <SourceLink url={l.url}>{l.year ?? topicLabel[x.topic]}</SourceLink>
                    </Fragment>
                  ))}
                </p>
              ))}
              <p>
                {dict.common.fetchedAt}
                {sep}
                <time dateTime={g.from} className="whitespace-nowrap">
                  {formatDate(g.from, locale)}
                </time>
                {formatDate(g.from, locale) !== formatDate(g.to, locale) && (
                  <>
                    {' – '}
                    <time dateTime={g.to} className="whitespace-nowrap">
                      {formatDate(g.to, locale)}
                    </time>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      ),
    },
  ]

  // Every program gets the same share of the width. Phones show exactly two (the rest a swipe away,
  // see CompareScroller); from sm up all of them share the frame. 2px: the frame's border.
  const label = locale === 'zh' ? '[--label:4.25rem] sm:[--label:7rem]' : '[--label:5.75rem] sm:[--label:8rem]'
  return (
    <div className={`-mt-3 ${label}`}>
      <CompareListSync ids={ids} />
      <CompareScroller count={items.length} labels={t} action={<CompareClear locale={locale} ids={ids} label={t.clear} />}>
        <table
          style={{ '--programs': items.length } as React.CSSProperties}
          className="w-[calc(var(--label)+var(--programs)*(100cqw-2px-var(--label))/2)] table-fixed border-separate border-spacing-0 border-t-0! text-sm sm:w-full"
        >
          <thead>
            <tr>
              <th className={`${rowHead} w-(--label)`} scope="col">
                <span className="sr-only">{t.title}</span>
              </th>
              {items.map((i) => (
                <th key={i.programId} scope="col" className={`${cell} snap-start pt-2 text-left font-semibold`}>
                  <Link
                    href={`/${locale}/${i.wholeSchool ? `schools/${i.institution.id}` : `programs/${i.programId}`}`}
                    prefetch={false}
                    className="text-brand hover:underline"
                  >
                    {title(i)}
                  </Link>
                </th>
              ))}
            </tr>
            <tr>
              <td className={`${rowHead} border-b border-line`} />
              {items.map((i) => (
                <td key={i.programId} className={`${cell} border-b border-line`}>
                  <CompareRemove locale={locale} ids={ids} id={i.programId} name={title(i)} labels={t} />
                </td>
              ))}
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>*]:border-b-0">
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row" className={`${rowHead} ${line}`}>
                  {r.label}
                </th>
                {items.map((i) => (
                  <td key={i.programId} className={`${cell} ${line}`}>
                    {r.render(i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </CompareScroller>
    </div>
  )
}

function SourceLink({ url, children }: { url: string | null; children: React.ReactNode }) {
  const href = safeHttpUrl(url)
  if (!href) return children
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {children}
    </a>
  )
}
