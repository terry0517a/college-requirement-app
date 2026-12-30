import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, htmlLang } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import SearchForm from '@/components/SearchForm'
import { getFields } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import { SITE_URL } from '@/lib/site-url'

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const { home, site } = await getDictionary(locale)
  return pageMetadata({ locale, path: '', title: home.metaTitle, description: site.description })
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  const fields = await getFields()
  const regions = [
    { key: 'tw', label: dict.region.tw },
    { key: 'us', label: dict.region.us },
    { key: 'all', label: dict.region.all },
  ] as const
  const index = [
    { href: `/${locale}/explore`, title: dict.home.featExploreTitle, desc: dict.home.featExploreDesc },
    { href: `/${locale}/compare`, title: dict.home.featCompareTitle, desc: dict.home.featCompareDesc },
    { href: `/${locale}/profile`, title: dict.home.featFitTitle, desc: dict.home.featFitDesc },
    { href: `/${locale}/cases`, title: dict.home.featCasesTitle, desc: dict.home.featCasesDesc },
  ]
  const regionDesc = { tw: dict.home.regionTwDesc, us: dict.home.regionUsDesc, all: dict.home.regionAllDesc }
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: dict.site.name,
    description: dict.site.description,
    url: `${SITE_URL}/${locale}`,
    inLanguage: htmlLang[locale],
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/${locale}/explore?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  }
  return (
    <div className="space-y-14">
      {/* Our own strings only; "<" is escaped so that no text could ever close the script tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      {/* grid-cols-1 is minmax(0, 1fr): without it large text widens the column past the screen. */}
      <section className="grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pt-6">
        <div>
          <p className="kicker">{dict.home.eyebrow}</p>
          <h1 className="mt-5 text-[1.75rem] leading-[1.35] font-semibold sm:text-[2.5rem] sm:leading-[1.3] wrap-anywhere sm:[word-break:keep-all]">
            {dict.home.headlineLead}
            <span className="marker">{dict.home.headlineMark}</span>
          </h1>
          <p className="mt-5 max-w-xl leading-relaxed text-subtle">{dict.site.tagline}</p>
          <SearchForm locale={locale} dict={dict} className="mt-10" />
          <p className="mt-8 text-sm">
            <Link
              href={`/${locale}/profile`}
              prefetch={false}
              className="font-semibold underline decoration-brand decoration-2 underline-offset-4 hover:text-brand"
            >
              {dict.home.profileCta}
            </Link>
          </p>
        </div>

        <div>
          <h2 className="kicker border-b border-line pb-3 font-sans">{dict.home.featuresTitle}</h2>
          <ol>
            {index.map((f, n) => (
              <li key={f.href} className="border-b border-line">
                <Link href={f.href} prefetch={false} className="group flex gap-3 py-3.5">
                  <span className="text-sm leading-7 font-semibold text-brand tabular-nums">{String(n + 1).padStart(2, '0')}</span>
                  <span>
                    <span className="block font-semibold group-hover:text-brand">{f.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-subtle">{f.desc}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section>
        <h2 className="section-title">{dict.home.browseByRegion}</h2>
        <div className="mt-1 grid gap-x-12 sm:grid-cols-3">
          {regions.map((r) => (
            <Link
              key={r.key}
              href={`/${locale}/explore?region=${r.key}`}
              prefetch={false}
              className="group block border-b border-line py-4"
            >
              <span className="block text-lg font-semibold group-hover:text-brand">{r.label}</span>
              <span className="mt-1 block text-sm leading-relaxed text-subtle">{regionDesc[r.key]}</span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="section-title">{dict.home.browseByField}</h2>
        <ul className="mt-1 columns-2 gap-x-12 sm:columns-3 lg:columns-5">
          {fields.map((f) => (
            <li key={f.code} className="break-inside-avoid border-b border-line">
              <Link
                href={`/${locale}/explore?field=${encodeURIComponent(f.code)}`}
                prefetch={false}
                className="block py-2.5 hover:text-brand"
              >
                {locale === 'zh' ? f.name_zh : f.name_en}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-x-10 gap-y-3 rounded-xl bg-tint px-5 py-4 sm:flex-row sm:items-center sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{dict.home.trustTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-subtle">{dict.home.trustBody}</p>
        </div>
        <Link
          href={`/${locale}/about`}
          prefetch={false}
          className="shrink-0 text-sm font-semibold underline decoration-brand decoration-2 underline-offset-4 hover:text-brand"
        >
          {dict.home.trustLink}
        </Link>
      </section>
    </div>
  )
}
