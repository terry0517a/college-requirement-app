import type { Metadata } from 'next'
import Link from 'next/link'
import { locale as rootLocale } from 'next/root-params'
import SearchForm from '@/components/SearchForm'
import { defaultLocale, hasLocale, type Locale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import { pageMetadata } from '@/lib/seo'

// not-found receives no params; the language is a root param, readable from here.
async function currentLocale(): Promise<Locale> {
  const l = await rootLocale()
  return l && hasLocale(l) ? l : defaultLocale
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale()
  const t = (await getDictionary(locale)).notFound
  return pageMetadata({ locale, path: null, title: t.title, description: t.description })
}

export default async function NotFound() {
  const locale = await currentLocale()
  const dict = await getDictionary(locale)
  const link = 'inline-block py-1.5 text-brand underline underline-offset-4'
  return (
    <div className="space-y-5">
      <h1 className="page-title">{dict.notFound.title}</h1>
      <p className="max-w-xl leading-relaxed text-subtle">{dict.notFound.body}</p>
      <SearchForm locale={locale} dict={dict} />
      <ul className="flex flex-wrap gap-x-6 text-sm">
        <li>
          <Link href={`/${locale}/explore`} prefetch={false} className={link}>
            {dict.notFound.explore}
          </Link>
        </li>
        <li>
          <Link href={`/${locale}`} prefetch={false} className={link}>
            {dict.notFound.back}
          </Link>
        </li>
      </ul>
    </div>
  )
}
