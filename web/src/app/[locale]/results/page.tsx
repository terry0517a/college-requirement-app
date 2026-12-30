import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { getFields } from '@/lib/data'
import NoScript from '@/components/NoScript'
import ResultsView from '@/components/ResultsView'

/** CAC's programme rules for the 116 admission year (entry 2027), the newest ones published. */
const RULES_URL = 'https://www.cac.edu.tw/apply116/query.php'

export async function generateMetadata({ params }: PageProps<'/[locale]/results'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  return {
    title: (await getDictionary(locale)).results.title,
    alternates: { languages: { 'zh-Hant-TW': '/zh/results', en: '/en/results' } },
    robots: { index: false, follow: true },
  }
}

export default async function ResultsPage({ params }: PageProps<'/[locale]/results'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  const t = dict.results
  const fields = (await getFields()).map((f) => ({ code: f.code, name: locale === 'zh' ? f.name_zh : f.name_en }))
  return (
    <div className="space-y-5">
      <h1 className="page-title">{t.title}</h1>
      <div className="max-w-3xl space-y-1.5 text-sm text-subtle">
        <p>{t.note}</p>
        <p>
          {t.noteEdge}
          {locale === 'en' && ' '}
          {t.noteUs}
        </p>
        <p>
          {t.rulesText}
          {locale === 'en' && ' '}
          <a href={RULES_URL} target="_blank" rel="noopener noreferrer" className="underline">
            {t.rulesLink}
          </a>
        </p>
      </div>
      <NoScript locale={locale} t={dict.profile} />
      <ResultsView locale={locale} fit={dict.fit} t={t} fields={fields} />
    </div>
  )
}
