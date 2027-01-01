import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { getSources } from '@/lib/data'
import { safeHttpUrl } from '@/lib/url'
import { CONVERSION_SOURCES } from '@/lib/fit/convert'
import actSat from '@/lib/fit/data/act-sat.json'
import gsatPercentiles from '@/lib/fit/data/gsat-percentiles.json'
import gsatStandards from '@/lib/fit/data/gsat-standards.json'
import satPercentiles from '@/lib/fit/data/sat-percentiles.json'
import { fillTemplate, formatDate, listSep } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { getCoverageCached, latestFetchBySourceCached } from '@/lib/site-data'
import { formatYears } from '@/lib/year-list'

export async function generateMetadata({ params }: PageProps<'/[locale]/about'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const t = (await getDictionary(locale)).about
  return pageMetadata({ locale, path: '/about', title: t.title, description: t.metaDescription })
}

export default async function AboutPage({ params }: PageProps<'/[locale]/about'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  const t = dict.about
  const [sources, coverage, fetched] = await Promise.all([getSources(), getCoverageCached(), latestFetchBySourceCached()])
  const { years } = coverage
  const scope = [
    [t.scopeTwStandards, years.twStandards],
    [t.scopeTwScreening, years.twScreening],
    [t.scopeTwPlacement, years.twPlacement],
    [t.scopeTwStar, years.twStar],
    [t.scopeTwTech, years.twTech],
    [t.scopeTwTuition, years.twTuition],
    [t.scopeUsAdmission, years.usAdmission],
    [t.scopeUsTuition, years.usTuition],
  ] as const
  const notCovered = [t.scopeNotVocational, t.scopeNotStage2, t.scopeNotCc]
  const exampleYear = years.twScreening.at(-1) ?? years.twPlacement.at(-1) ?? 2026
  const n = (x: number) => x.toLocaleString('en-US')
  // Names and licences as the database has them, unless this page knows a translation.
  const sourceNames: Record<string, string | undefined> = t.sourceNames
  const licenses: Record<string, string | undefined> = {
    '公開資料（政府資訊）': t.licenseGov,
    'Public domain (U.S. Government work)': t.licenseUsGov,
    '政府資料開放授權條款－第1版': t.licenseOgdl,
  }
  const fitRefs = new Map<object, string>([
    [gsatStandards.source, t.fitRefStandards],
    [gsatPercentiles.source, t.fitRefPercentiles],
    [satPercentiles.source, t.fitRefSat],
    [actSat.source, t.fitRefAct],
  ])
  const schedule = [
    [t.scheduleHipo, t.scheduleHipoWhen],
    [t.scheduleOpenalex, t.scheduleOpenalexWhen],
    [t.scheduleUac, t.scheduleUacWhen],
    [t.scheduleScorecard, t.scheduleScorecardWhen],
    [t.scheduleCac, t.scheduleCacWhen],
    [t.scheduleStar, t.scheduleStarWhen],
    [t.scheduleMoe, t.scheduleMoeWhen],
    [t.scheduleJctv, t.scheduleJctvWhen],
  ]
  const h2 = 'section-title'
  const sep = locale === 'zh' ? '：' : ': '
  return (
    <div className="min-w-0 space-y-12">
      <h1 className="page-title">{t.title}</h1>
      <section className="space-y-4">
        <h2 className={h2}>{t.purposeTitle}</h2>
        <p>{t.purposeBody}</p>
        <p>{t.madeBy}</p>
        <p>{t.purposeIndependent}</p>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.scopeTitle}</h2>
        <p>
          {fillTemplate(t.scopeCount, {
            tw: n(coverage.schools.tw),
            programs: n(coverage.twPrograms),
            us: n(coverage.schools.us),
          })}
        </p>
        <table className="w-full max-w-2xl text-left">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-4">{t.scopeRoute}</th>
              <th scope="col" className="py-2 whitespace-nowrap">{t.scopeYears}</th>
            </tr>
          </thead>
          <tbody>
            {scope.map(([name, ys]) => (
              <tr key={name} className="border-b border-line align-baseline">
                <th scope="row" className="py-2 pr-4 font-normal wrap-anywhere">{name}</th>
                <td className="py-2 whitespace-nowrap tabular-nums">{formatYears(ys, listSep(locale)) || dict.common.noData}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-subtle">
          {fillTemplate(t.scopeYearsNote, { year: String(exampleYear), roc: String(exampleYear - 1911) })}
        </p>
        <p className="text-sm text-subtle">{t.scopeUsNote}</p>
        <h3 className="font-semibold">{t.scopeNotTitle}</h3>
        <ul className="list-disc space-y-1 pl-5 marker:text-subtle">
          {notCovered.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.sourcesTitle}</h2>
        <p>{t.sourcesIntro}</p>
        <p>{t.programNames}</p>
        <ul className="space-y-2">
          {sources.map((s) => {
            const href = safeHttpUrl(s.url)
            return (
              <li key={s.id} className="break-words">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                    {sourceNames[s.code] ?? s.name}
                  </a>
                ) : (
                  (sourceNames[s.code] ?? s.name)
                )}
                <span className="block text-sm text-subtle">
                  {t.license}
                  {sep}
                  {s.license ? (licenses[s.license] ?? s.license) : t.noLicense}
                  {fetched[s.code] && ` · ${t.lastFetched}${sep}${formatDate(fetched[s.code], locale)}`}
                </span>
              </li>
            )
          })}
        </ul>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.scheduleTitle}</h2>
        <p>{t.scheduleIntro}</p>
        <ul className="space-y-1">
          {schedule.map(([name, when]) => (
            <li key={name} className="break-words">
              <span className="font-medium">{name}</span>
              {sep}
              {when}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.machineTitle}</h2>
        <p>{t.machineBody}</p>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.fitTitle}</h2>
        <p>{t.fitTaiwan}</p>
        <p>{t.fitTech}</p>
        <p>{t.fitUs}</p>
        <p>{t.fitConvert}</p>
        <p>{t.fitExperience}</p>
        <h3 className="font-semibold">{t.fitSourcesTitle}</h3>
        <ul className="space-y-2">
          {CONVERSION_SOURCES.map((s) => {
            const href = safeHttpUrl(s.url)
            return (
              <li key={`${s.url}-${s.name}`} className="break-words">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand underline">
                    {fitRefs.get(s) ?? s.name}
                  </a>
                ) : (
                  (fitRefs.get(s) ?? s.name)
                )}
                <span className="block text-sm text-subtle">
                  {t.fitRetrieved}
                  {sep}
                  {s.retrievedAt}
                </span>
              </li>
            )
          })}
        </ul>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.disclaimerTitle}</h2>
        <p>{t.disclaimerBody1}</p>
        <p>{t.disclaimerBody2}</p>
        <p>{t.disclaimerBody3}</p>
      </section>
      <section id="report" className="space-y-4">
        <h2 className={h2}>{t.reportTitle}</h2>
        <p>{t.reportBody}</p>
        <p>
          <Link href={`/${locale}/report`} prefetch={false} className="text-brand underline">
            {t.reportLink}
          </Link>
        </p>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.casesTitle}</h2>
        <p>{t.casesSource}</p>
        <p>{t.casesChecks}</p>
        <p>{t.casesDelete}</p>
      </section>
      <section id="privacy" className="space-y-4">
        <h2 className={h2}>{t.privacyTitle}</h2>
        <p>{t.privacyBody}</p>
      </section>
      <section className="space-y-4">
        <h2 className={h2}>{t.usageTitle}</h2>
        <p>{t.usageBody}</p>
      </section>
    </div>
  )
}
