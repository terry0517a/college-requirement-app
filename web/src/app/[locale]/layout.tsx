import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { hasLocale, htmlLang, locales } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import SiteHeader from '@/components/SiteHeader'
import SiteFooter from '@/components/SiteFooter'
import CompareTray from '@/components/CompareTray'
import VisitBeacon from '@/components/VisitBeacon'
import { siteMetadata } from '@/lib/seo'
import '../globals.css'

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) return {}
  return siteMetadata(locale)
}

// The page background, so the browser's own bars blend in.
export const viewport: Viewport = { themeColor: '#faf8f2' }

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export default async function RootLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <html lang={htmlLang[locale]}>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          data-skip-link
          className="sr-only rounded-lg border border-line bg-surface px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-20 focus:px-4 focus:py-2"
        >
          {dict.nav.skip}
        </a>
        <SiteHeader locale={locale} dict={dict} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:py-10">
          <noscript>
            <p className="mb-6 rounded-lg bg-tint px-4 py-3 text-sm leading-relaxed">{dict.site.noscript}</p>
          </noscript>
          {children}
        </main>
        <SiteFooter locale={locale} dict={dict} />
        <Suspense fallback={null}>
          <CompareTray locale={locale} labels={dict.compare} />
        </Suspense>
        <Suspense fallback={null}>
          <VisitBeacon />
        </Suspense>
      </body>
    </html>
  )
}
