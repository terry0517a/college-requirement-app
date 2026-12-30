import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { hasLocale, type Locale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { cleanReportPath } from '@/lib/cases/report-input'
import { submissionsAvailable } from '@/lib/cases/submit'
import { pageMetadata } from '@/lib/seo'
import ReportForm from './ReportForm'

export async function generateMetadata({ params }: PageProps<'/[locale]/report'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const t = (await getDictionary(locale)).report
  return pageMetadata({ locale, path: '/report', title: t.title, description: t.intro, index: false })
}

type SearchParams = PageProps<'/[locale]/report'>['searchParams']

async function FormOrNotice({ locale, searchParams }: { locale: Locale; searchParams: SearchParams }) {
  await connection()
  const dict = await getDictionary(locale)
  if (!submissionsAvailable()) {
    return (
      <p role="status" className="card p-4">
        {dict.report.unavailable}
      </p>
    )
  }
  const raw = (await searchParams).path
  const path = cleanReportPath((Array.isArray(raw) ? raw[0] : raw) ?? '')
  return (
    <ReportForm
      key={path}
      locale={locale}
      path={path}
      t={dict.report}
      errors={{ ...dict.caseForm.errors, ...dict.report.errors }}
      count={dict.caseForm.count}
    />
  )
}

export default async function ReportPage({ params, searchParams }: PageProps<'/[locale]/report'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const t = (await getDictionary(locale)).report
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-3">
        <h1 className="page-title">{t.title}</h1>
        <p className="text-subtle">{t.intro}</p>
      </div>
      <Suspense fallback={null}>
        <FormOrNotice locale={locale} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
