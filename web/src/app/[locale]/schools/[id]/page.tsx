import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, locales, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { getSchoolCached, listSchoolIdsForPrerender } from '@/lib/data'
import { fillTemplate, formatMoney, formatPercent, listSep } from '@/lib/format'
import { reportHref } from '@/lib/report-link'
import { pageMetadata, schoolJsonLd } from '@/lib/seo'
import { safeHttpUrl } from '@/lib/url'
import { displayName } from '@/lib/names'
import { placeName } from '@/lib/places'
import { parseId } from '@/lib/ids'
import type { SchoolDetail } from '@/lib/queries/school'
import Link from 'next/link'
import Breadcrumbs from '@/components/Breadcrumbs'
import JsonLd from '@/components/JsonLd'
import CaseSection from '@/components/CaseSection'
import CompareButton from '@/components/CompareButton'
import FitSummary, { FitBudgetNote } from '@/components/FitSummary'
import NoData from '@/components/NoData'
import ProgramList from '@/components/ProgramList'
import SchoolToc from '@/components/SchoolToc'
import UsAdmissionTable from '@/components/UsAdmissionTable'
import SourceNote from '@/components/SourceNote'
import StrengthList from '@/components/StrengthList'
import TwTuition from '@/components/TwTuition'

export async function generateStaticParams() {
  const ids = await listSchoolIdsForPrerender(20)
  return locales.flatMap((locale) => ids.map((id) => ({ locale, id: String(id) })))
}

export async function generateMetadata({ params }: PageProps<'/[locale]/schools/[id]'>): Promise<Metadata> {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const school = await getSchoolCached(id)
  if (!school) notFound()
  const i = school.institution
  const t = (await getDictionary(locale)).school
  const name = displayName(locale, i.nameZh, i.nameEn)
  return pageMetadata({
    locale,
    path: `/schools/${id}`,
    title: name,
    description: fillTemplate(i.country === 'TW' ? t.metaDescriptionTW : t.metaDescriptionUS, { name }),
  })
}

// notFound() runs here, before any <Suspense>, so bad ids get a real 404.
export default async function SchoolPage({ params }: PageProps<'/[locale]/schools/[id]'>) {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const school = await getSchoolCached(id)
  if (!school) notFound()
  const dict = await getDictionary(locale)
  return <SchoolView school={school} locale={locale} dict={dict} />
}

function SchoolView({ school, locale, dict }: { school: SchoolDetail; locale: Locale; dict: Dictionary }) {
  const t = dict.school
  const i = school.institution
  const labels = { source: dict.common.source, fetched: dict.common.fetchedAt }
  const webUrl = safeHttpUrl(i.webUrl)
  const name = displayName(locale, i.nameZh, i.nameEn)
  const otherRaw = locale === 'zh' ? i.nameEn : i.nameZh
  const other = otherRaw && otherRaw !== name ? otherRaw : null
  const place = placeName(i, locale)
  const toc = [
    { id: 'summary', label: t.summary },
    { id: 'admissions', label: t.admissions },
    { id: 'strengths', label: t.strengths },
    { id: 'costs', label: t.costs },
    { id: 'cases', label: dict.cases.section },
    { id: 'sources', label: t.sources },
  ]
  const fieldName = (f: { nameZh: string; nameEn: string }) => (locale === 'zh' ? f.nameZh : f.nameEn)
  const usFields = [
    ...new Set(school.programs.filter((p) => p.field).map((p) => fieldName(p.field!))),
  ]
  const zeroTuition = school.costs.some((c) => c.local === 0 || c.outOfState === 0)
  const money = (n: number | null, currency: string) => `${formatMoney(n, currency, locale)}${n === 0 ? '*' : ''}`
  const th = 'px-3 py-2.5 text-left align-bottom font-medium'
  const td = 'px-3 py-2.5 whitespace-nowrap'
  const blockLabel = {
    institution: t.blockInstitution,
    place: t.blockPlace,
    admission: t.blockAdmission,
    cost: t.blockCost,
    stat: t.blockStat,
    strength: t.blockStrength,
  }

  return (
    <div className="lg:flex lg:gap-8">
      <SchoolToc items={toc} label={t.toc} />
      <div className="min-w-0 flex-1 space-y-12 pt-4 lg:pt-0">
        <section id="summary" className="scroll-mt-16 space-y-4">
          <JsonLd data={schoolJsonLd({ ...i, webUrl }, locale)} />
          <Breadcrumbs
            locale={locale}
            label={dict.nav.breadcrumb}
            trail={[
              { name: dict.explore.title, path: '/explore' },
              { name, path: `/schools/${i.id}` },
            ]}
          />
          <p className="kicker">
            {[i.country === 'TW' ? dict.explore.countryTW : dict.explore.countryUS, i.control ? dict.explore[i.control] : null].filter(Boolean).join('・')}
          </p>
          <h1 className="text-2xl leading-snug font-semibold break-words sm:text-[2rem]">{name}</h1>
          {other && <p className="text-subtle break-words">{other}</p>}
          <FitSummary instId={i.id} country={i.country} labels={dict.fit} />
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] [&_dd]:[overflow-wrap:anywhere] gap-x-6 gap-y-2 text-sm">
            <dt className="text-subtle">{t.country}</dt>
            <dd>{i.country === 'TW' ? dict.explore.countryTW : dict.explore.countryUS}</dd>
            {place && (
              <>
                <dt className="text-subtle">{i.country === 'TW' ? t.locationTw : t.location}</dt>
                <dd>{place}</dd>
              </>
            )}
            {i.control && (
              <>
                <dt className="text-subtle">{t.control}</dt>
                <dd>{dict.explore[i.control]}</dd>
              </>
            )}
            {webUrl && (
              <>
                <dt className="text-subtle">{t.website}</dt>
                <dd className="break-all">
                  <a href={webUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                    {webUrl}
                  </a>
                </dd>
              </>
            )}
          </dl>
          {school.us && (
            <div>
              <CompareButton programId={school.us.allProgramId} labels={dict.compare} />
            </div>
          )}
          <SourceNote name={i.source.name} url={i.source.url} fetchedAt={i.fetchedAt} locale={locale} labels={labels} />
          {i.placeSource && (
            <SourceNote name={i.placeSource.name} url={i.placeSource.url} fetchedAt={i.placeSource.fetchedAt} locale={locale} labels={labels} />
          )}
        </section>

        <section id="admissions" className="scroll-mt-16 space-y-4">
          <h2 className="section-title">{t.admissions}</h2>
          {i.country === 'US' ? (
            !school.us ? (
              <NoData label={dict.common.noData} />
            ) : (
            <>
              <UsAdmissionTable us={school.us} locale={locale} dict={dict}>
                {usFields.length > 0 && (
                  <p className="text-sm">
                    <span className="text-subtle">{t.usFields}{locale === 'zh' ? '：' : ': '}</span>
                    {usFields.join(listSep(locale))}
                  </p>
                )}
              </UsAdmissionTable>
            </>
            )
          ) : (
            <>
              <ProgramList
                rows={school.programs.map((p) => ({
                  id: p.id,
                  nameZh: p.nameZh,
                  nameEn: p.nameEn,
                  field: p.field && { code: p.field.code, label: fieldName(p.field) },
                  hasApply: p.hasApply,
                  hasSieve: p.hasSieve,
                  distribution: p.distribution,
                  hasTech: p.hasTech,
                  tech: p.tech,
                  hasStar: p.hasStar,
                  oldOnly: p.oldOnly,
                }))}
                locale={locale}
                labels={t}
                noData={dict.common.noData}
              />
              {school.twSources.map((s) => (
                <SourceNote key={`${s.name}-${s.url}`} name={s.name} url={s.url} fetchedAt={s.fetchedAt} locale={locale} labels={labels} />
              ))}
            </>
          )}
        </section>

        <section id="strengths" className="scroll-mt-16 space-y-4">
          <h2 className="section-title">{t.strengths}</h2>
          <StrengthList strengths={school.strengths} locale={locale} dict={dict} />
          {school.strengths.source && school.strengths.fetchedAt && (
            <SourceNote
              name={school.strengths.source.name}
              url={school.strengths.source.url}
              fetchedAt={school.strengths.fetchedAt}
              locale={locale}
              labels={labels}
            />
          )}
        </section>

        <section id="costs" className="scroll-mt-16 space-y-4">
          <h2 className="section-title">{i.country === 'TW' ? t.costsTitleTw : t.costsTitle}</h2>
          {i.country === 'US' && school.costs.length > 0 ? (
            <>
              <table className="w-full text-sm">
                <caption className="sr-only">{t.costsCaption}</caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className={th}>{t.dataYear}{t.dataYearExample}</th>
                    <th scope="col" className={th}>{t.local}</th>
                    <th scope="col" className={th}>{t.outOfState}</th>
                  </tr>
                </thead>
                <tbody>
                  {school.costs.map((c) => (
                    <tr key={c.year} className="border-b border-line">
                      <th scope="row" className={`${td} text-left font-normal`}>{c.year}</th>
                      <td className={td}>{money(c.local, c.currency)}</td>
                      <td className={td}>{money(c.outOfState, c.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {zeroTuition && <p className="text-xs text-subtle">{t.tuitionZero}</p>}
              <p className="text-xs text-subtle">{t.costNote}</p>
              <FitBudgetNote instId={i.id} country={i.country} labels={dict.fit} locale={locale} />
              {school.costSources.map((x) => (
                <SourceNote key={`${x.name}-${x.url}`} name={x.name} url={x.url} fetchedAt={x.fetchedAt} locale={locale} labels={labels} />
              ))}
            </>
          ) : school.twTuition.length > 0 ? (
            <TwTuition years={school.twTuition} dict={dict} locale={locale} />
          ) : (
            <NoData label={i.country === 'TW' ? t.tuitionTw : dict.common.noData} />
          )}
          {school.stat && (
            <div className="space-y-2 pt-2">
              <h3 className="text-sm font-semibold">{t.schoolStats}</h3>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 sm:grid-cols-[auto_minmax(0,1fr)] [&_dd]:whitespace-nowrap [&_dd]:tabular-nums gap-y-2 text-sm">
                {school.stat.studentSize !== null && (
                  <>
                    <dt className="text-subtle">{t.students}</dt>
                    <dd>{school.stat.studentSize.toLocaleString(locale === 'zh' ? 'zh-TW' : 'en-US')}</dd>
                  </>
                )}
                {school.stat.completionRate !== null && (
                  <>
                    <dt className="text-subtle">{t.completion}</dt>
                    <dd>{formatPercent(school.stat.completionRate, locale)}</dd>
                  </>
                )}
                {school.stat.medianEarnings !== null && (
                  <>
                    <dt className="text-subtle">{t.earnings}</dt>
                    <dd>{formatMoney(school.stat.medianEarnings, school.stat.currency ?? 'USD', locale)}</dd>
                  </>
                )}
              </dl>
              <p className="text-xs text-subtle">{t.statYear.replace('{year}', String(school.stat.year))}</p>
              <SourceNote
                name={school.stat.source.name}
                url={school.stat.source.url}
                fetchedAt={school.stat.fetchedAt}
                locale={locale}
                labels={labels}
              />
            </div>
          )}
        </section>

        <section id="cases" className="scroll-mt-16 space-y-4">
          <h2 className="section-title">{dict.cases.sectionTitle}</h2>
          <CaseSection institutionId={i.id} programId={null} locale={locale} dict={dict} />
          {i.country === 'US' && i.nameEn && (
            <p className="text-sm">
              <a
                href={`https://www.reddit.com/r/collegeresults/search/?q=${encodeURIComponent(i.nameEn)}&restrict_sr=1`}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-brand underline"
              >
                {dict.cases.reddit}
              </a>
              <span className="text-subtle"> ({dict.cases.externalNote})</span>
            </p>
          )}
        </section>

        <section id="sources" className="scroll-mt-16 space-y-4">
          <h2 className="section-title">{t.sources}</h2>
          <ul className="space-y-2">
            {school.sources.map((s) => (
              <li key={`${s.block}-${s.name}-${s.url}`} className="text-sm">
                <span className="font-medium">{blockLabel[s.block]}</span>
                <SourceNote name={s.name} url={s.url} fetchedAt={s.fetchedAt} locale={locale} labels={labels} />
              </li>
            ))}
          </ul>
          <p className="text-sm text-subtle">
            {dict.report.pageHint}{' '}
            <Link href={reportHref(locale, `/${locale}/schools/${i.id}`)} prefetch={false} className="text-brand underline">
              {dict.nav.report}
            </Link>
          </p>
        </section>
      </div>
    </div>
  )
}
