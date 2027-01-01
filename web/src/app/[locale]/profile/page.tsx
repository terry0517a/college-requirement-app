import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { getFields } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import ProfileForm from '@/components/ProfileForm'

export async function generateMetadata({ params }: PageProps<'/[locale]/profile'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return pageMetadata({
    locale,
    path: '/profile',
    title: dict.profile.title,
    description: [dict.home.featFitDesc, dict.profile.privacy].join(locale === 'zh' ? '' : ' '),
    index: false,
  })
}

export default async function ProfilePage({ params }: PageProps<'/[locale]/profile'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  const fields = (await getFields()).map((f) => ({ code: f.code, name: locale === 'zh' ? f.name_zh : f.name_en }))
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="page-title">{dict.profile.title}</h1>
        <p className="text-sm text-subtle">{dict.profile.privacy}</p>
      </div>
      <ProfileForm locale={locale} fields={fields} t={dict.profile} subjects={dict.fit.subjects} reviewItems={dict.fit.reviewNames} />
    </div>
  )
}
