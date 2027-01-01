/**
 * Page metadata: title, description, canonical, hreflang, link preview.
 *
 * Usage, in a page.tsx under app/[locale]:
 *
 *   export async function generateMetadata({ params }: PageProps<'/[locale]/schools/[id]'>): Promise<Metadata> {
 *     const { locale, id } = await params
 *     if (!hasLocale(locale)) notFound()
 *     ...
 *     return pageMetadata({
 *       locale,
 *       path: `/schools/${id}`,        // no locale prefix, no query string; '' is the home page
 *       title: '國立臺灣大學',            // WITHOUT the site name: the helper adds " | University Finder"
 *       description: '…',               // one or two sentences in the page's language, about this page
 *       index: false,                   // only for personal or endless pages: compare, profile, results
 *     })
 *   }
 *
 * - Return the result as it is. If a field must be added, spread it: `{ ...pageMetadata(…), other }`.
 *   Do not also return your own `alternates` or `openGraph`: Next replaces those objects whole
 *   instead of merging them, which would drop the canonical, hreflang or preview image.
 * - `path` is the address to index. For a page with filters pass the bare path ('/explore'), so all
 *   filter combinations share one canonical.
 * - `path: null` is for pages without an address of their own (the 404 page): no canonical, no hreflang.
 * - Server only, synchronous, no database access.
 */
import 'server-only'
import type { Metadata } from 'next'
import { defaultLocale, hasLocale, htmlLang, locales, type Locale } from '@/i18n/config'
import en from '@/i18n/en.json'
import zh from '@/i18n/zh.json'
import { SITE_URL } from './site-url'

const site = { zh: zh.site, en: en.site }
const ogLocale: Record<Locale, string> = { zh: 'zh_TW', en: 'en_US' }

/** '/en/about/?x=1' -> '/about'; '/' -> ''. */
function cleanPath(path: string): string {
  const segments = path.split(/[?#]/)[0].split('/').filter(Boolean)
  if (segments.length > 0 && hasLocale(segments[0])) segments.shift()
  return segments.map((s) => `/${s}`).join('')
}

/** Absolute URLs of a page in every language, keyed by hreflang. x-default is the Chinese page. */
export function languageAlternates(path: string) {
  const url = (l: Locale) => `${SITE_URL}/${l}${cleanPath(path)}`
  return { [htmlLang.zh]: url('zh'), [htmlLang.en]: url('en'), 'x-default': url(defaultLocale) }
}

function openGraphBase(locale: Locale) {
  return {
    type: 'website' as const,
    siteName: site[locale].name,
    locale: ogLocale[locale],
    alternateLocale: locales.filter((l) => l !== locale).map((l) => ogLocale[l]),
    // app/opengraph-image.png, made by scripts/make-icons.mjs.
    images: [{ url: `${SITE_URL}/opengraph-image.png`, width: 1200, height: 630, alt: site[locale].name }],
  }
}

/** Defaults for the [locale] layout, for pages that set only a title. No canonical: children would inherit it. */
export function siteMetadata(locale: Locale): Metadata {
  const { name, description } = site[locale]
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: name, template: `%s | ${name}` },
    description,
    applicationName: name,
    openGraph: openGraphBase(locale),
    twitter: { card: 'summary_large_image' },
  }
}

export type PageMetadataInput = {
  locale: Locale
  /** Path below the locale, e.g. '/schools/12'; '' for home; null when the page has no address of its own. */
  path: string | null
  /** Page title without the site name. */
  title: string
  description: string
  /** false adds noindex (links are still followed). Default true. */
  index?: boolean
}

export function pageMetadata({ locale, path, title, description, index = true }: PageMetadataInput): Metadata {
  const url = path === null ? null : `${SITE_URL}/${locale}${cleanPath(path)}`
  return {
    // Absolute, because the layout's title template does not reach pages in the layout's own segment.
    title: { absolute: `${title} | ${site[locale].name}` },
    description,
    ...(path !== null && url && { alternates: { canonical: url, languages: languageAlternates(path) } }),
    openGraph: { ...openGraphBase(locale), title, description, ...(url && { url }) },
    twitter: { card: 'summary_large_image', title, description },
    ...(!index && { robots: { index: false, follow: true } }),
  }
}

export type Crumb = {
  name: string
  /** Path below the locale, as for pageMetadata: '/explore', '/schools/12'. */
  path: string
}

/** schema.org BreadcrumbList. The trail starts at the top and ends with the current page. */
export function breadcrumbJsonLd(locale: Locale, trail: Crumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: `${SITE_URL}/${locale}${cleanPath(c.path)}`,
    })),
  }
}

export type SchoolForSearch = {
  nameZh: string | null
  nameEn: string | null
  country: string
  city: string | null
  region: string | null
  /** The school's own website, already checked to be http(s). */
  webUrl: string | null
}

/** schema.org CollegeOrUniversity for a school page. Only what the data holds: nothing is guessed. */
export function schoolJsonLd(s: SchoolForSearch, locale: Locale) {
  const names = (locale === 'zh' ? [s.nameZh, s.nameEn] : [s.nameEn, s.nameZh]).filter((n): n is string => Boolean(n))
  return {
    '@context': 'https://schema.org',
    '@type': 'CollegeOrUniversity',
    name: names[0] ?? '',
    ...(names[1] && names[1] !== names[0] ? { alternateName: names[1] } : {}),
    ...(s.webUrl ? { url: s.webUrl } : {}),
    address: {
      '@type': 'PostalAddress',
      addressCountry: s.country,
      ...(s.region ? { addressRegion: s.region } : {}),
      ...(s.city ? { addressLocality: s.city } : {}),
    },
  }
}
