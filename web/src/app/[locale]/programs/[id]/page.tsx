import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, locales, type Locale } from '@/i18n/config'
import { getDictionary, type Dictionary } from '@/i18n/dictionaries'
import { getProgramCached, listProgramIdsForPrerender } from '@/lib/data'
import { formatEntryYear, listSep } from '@/lib/format'
import { displayName } from '@/lib/names'
import type { ProgramDetail } from '@/lib/queries/program'
import { isHomePage } from '@/lib/source-names'
import { safeHttpUrl } from '@/lib/url'
import { parseId } from '@/lib/ids'
import CaseSection from '@/components/CaseSection'
import CompareButton from '@/components/CompareButton'
import FitBadge from '@/components/FitBadge'
import DistributionTable from '@/components/DistributionTable'
import Glossary from '@/components/Glossary'
import GlossaryLink from '@/components/GlossaryLink'
import NoData from '@/components/NoData'
import SiblingPrograms, { SiblingHint, SiblingLinks } from '@/components/SiblingPrograms'
import SieveTable from '@/components/SieveTable'
import SourceLine from '@/components/SourceLine'
import SourceNote from '@/components/SourceNote'
import TwApplyRequirement from '@/components/TwApplyRequirement'
import UsAdmissionTable from '@/components/UsAdmissionTable'

export async function generateStaticParams() {
  const ids = await listProgramIdsForPrerender(20)
  return locales.flatMap((locale) => ids.map((id) => ({ locale, id: String(id) })))
}

export async function generateMetadata({ params }: PageProps<'/[locale]/programs/[id]'>): Promise<Metadata> {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const detail = await getProgramCached(id)
  if (!detail) notFound()
  return {
    title: displayName(locale, detail.program.nameZh, detail.program.nameEn),
    alternates: { languages: { 'zh-Hant-TW': `/zh/programs/${id}`, en: `/en/programs/${id}` } },
  }
}

// notFound() runs here, before any <Suspense>, so bad ids get a real 404.
export default async function ProgramPage({ params }: PageProps<'/[locale]/programs/[id]'>) {
  const { locale, id: raw } = await params
  if (!hasLocale(locale)) notFound()
  const id = parseId(raw)
  if (id === null) notFound()
  const detail = await getProgramCached(id)
  if (!detail) notFound()
  const dict = await getDictionary(locale)
  return <ProgramView detail={detail} locale={locale} dict={dict} />
}

function ProgramView({ detail, locale, dict }: { detail: ProgramDetail; locale: Locale; dict: Dictionary }) {
  const t = dict.program
  const labels = { source: dict.common.source, fetched: t.retrieved }
  const p = detail.program
  const i = detail.institution
  const name = displayName(locale, p.nameZh, p.nameEn)
  const webUrl = safeHttpUrl(i.webUrl)
  const schoolName = displayName(locale, i.nameZh, i.nameEn)
  const [latest, ...earlier] = detail.twApply
  // The blocks below name their own documents; this line is only for pages without any, and only
  // when it leads to a document rather than to an organisation's front page.
  const hasBlock = detail.twApply.length + detail.twSieve.length + detail.twDistribution.length > 0
  const showSource = !hasBlock && !isHomePage(p.source.url)
  const empty = (block: 'apply' | 'sieve' | 'distribution') => (
    <>
      <NoData label={dict.common.noData} />
      <SiblingHint siblings={detail.siblings} block={block} dict={dict} locale={locale} />
    </>
  )
  const h2 = 'section-title'

  return (
    <div className="min-w-0 space-y-12 pt-4">
      <section className="space-y-4">
        <h1 className="page-title break-words">{name}</h1>
        <p className="break-words">
          <Link href={`/${locale}/schools/${i.id}`} prefetch={false} className="text-brand hover:underline">
            {schoolName}
          </Link>
          {webUrl && (
            <>
              {' · '}
              <a href={webUrl} target="_blank" rel="noopener noreferrer" className="text-sm break-all text-subtle underline">
                {webUrl}
              </a>
            </>
          )}
        </p>
        {p.field && (
          <p className="text-sm text-subtle">
            {t.field}
            {locale === 'zh' ? '：' : ': '}
            {locale === 'zh' ? p.field.nameZh : p.field.nameEn}
          </p>
        )}
        <FitBadge programId={p.id} country={i.country} labels={dict.fit} locale={locale} detail />
        {detail.outdatedYears && (
          <div className="space-y-1 rounded-lg bg-tint px-3 py-2 text-sm" data-testid="outdated-name">
            <p>{t.outdated.replace('{years}', detail.outdatedYears.join(listSep(locale)))}</p>
            {detail.siblings.length > 0 && (
              <p className="break-words">
                {t.siblings}
                {locale === 'zh' ? '：' : ': '}
                <SiblingLinks siblings={detail.siblings.slice(0, 8)} locale={locale} />
              </p>
            )}
          </div>
        )}
        <CompareButton programId={p.id} labels={dict.compare} />
        {showSource && (
          <SourceNote name={p.source.name} url={p.source.url} fetchedAt={p.fetchedAt} locale={locale} labels={labels} />
        )}
      </section>

      {i.country === 'US' ? (
        <section className="space-y-4">
          <h2 className={h2}>{dict.school.admissions}</h2>
          <p className="text-sm text-subtle">{t.usSchoolLevel}</p>
          {detail.us ? <UsAdmissionTable us={detail.us} locale={locale} dict={dict} /> : <NoData label={dict.common.noData} />}
        </section>
      ) : (
        <>
          <section id="apply" className="scroll-mt-16 space-y-4">
            <h2 className={h2}>{t.apply}</h2>
            {latest ? (
              <>
                <h3 className="pt-1 font-semibold">{formatEntryYear(latest.year, locale)}</h3>
                <TwApplyRequirement requirement={latest.requirement} locale={locale} dict={dict} />
                {earlier.map((a) => (
                  <details key={a.year} className="border-t border-line pt-3">
                    <summary className="cursor-pointer font-semibold">{formatEntryYear(a.year, locale)}</summary>
                    <div className="pt-3">
                      <TwApplyRequirement requirement={a.requirement} locale={locale} dict={dict} />
                    </div>
                  </details>
                ))}
                <SourceLine rows={detail.twApply} dict={dict} locale={locale} />
              </>
            ) : (
              empty('apply')
            )}
          </section>

          <section id="sieve" className="scroll-mt-16 space-y-4">
            <h2 className={h2}>{t.sieveHistory}</h2>
            {detail.twSieve.length > 0 ? (
              <>
                <p className="text-sm text-subtle">
                  {t.sieveNote} <GlossaryLink term="multiplier">{t.howSteps}</GlossaryLink>
                </p>
                <SieveTable rows={detail.twSieve} dict={dict} locale={locale} />
                <SourceLine rows={detail.twSieve} dict={dict} locale={locale} />
              </>
            ) : (
              empty('sieve')
            )}
          </section>

          <section id="distribution" className="scroll-mt-16 space-y-4">
            <h2 className={h2}>{t.distribution}</h2>
            {detail.twDistribution.length > 0 ? (
              <>
                <DistributionTable rows={detail.twDistribution} dict={dict} locale={locale} />
                <p className="text-xs text-subtle">{t.distNote}</p>
                <SourceLine rows={detail.twDistribution} dict={dict} locale={locale} />
              </>
            ) : (
              empty('distribution')
            )}
          </section>

          {detail.siblings.length > 0 && (
            <section id="siblings" className="scroll-mt-16 space-y-3">
              <h2 className={h2}>{t.siblings}</h2>
              <SiblingPrograms siblings={detail.siblings} dict={dict} locale={locale} />
            </section>
          )}

          <Glossary dict={dict} locale={locale} />
        </>
      )}

      <section id="cases" className="scroll-mt-16 space-y-4">
        <h2 className={h2}>{dict.cases.sectionTitle}</h2>
        {/* US programs are school-level, so they show the school's cases */}
        <CaseSection institutionId={i.id} programId={i.country === 'TW' ? p.id : null} locale={locale} dict={dict} />
      </section>
    </div>
  )
}
