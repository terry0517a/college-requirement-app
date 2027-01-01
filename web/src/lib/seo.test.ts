// @vitest-environment node
import { breadcrumbJsonLd, pageMetadata, schoolJsonLd, siteMetadata } from './seo'
import { SITE_URL } from './site-url'

const base = { locale: 'zh', path: '/schools/1', title: '國立臺灣大學', description: '台大的錄取標準' } as const

test('title carries the site name, whatever segment it is used in', () => {
  expect(pageMetadata(base).title).toEqual({ absolute: '國立臺灣大學 | University Finder' })
  expect(pageMetadata({ ...base, locale: 'en', title: 'NTU' }).title).toEqual({ absolute: 'NTU | University Finder' })
})

test('canonical is the page in its own language; alternates are always the full set', () => {
  for (const locale of ['zh', 'en'] as const) {
    expect(pageMetadata({ ...base, locale }).alternates).toEqual({
      canonical: `${SITE_URL}/${locale}/schools/1`,
      languages: {
        'zh-Hant-TW': `${SITE_URL}/zh/schools/1`,
        en: `${SITE_URL}/en/schools/1`,
        'x-default': `${SITE_URL}/zh/schools/1`,
      },
    })
  }
})

test('path is forgiving: home, trailing slash, locale prefix, query and hash all lead to one address', () => {
  const canonical = (path: string) => pageMetadata({ ...base, path }).alternates?.canonical
  expect(canonical('')).toBe(`${SITE_URL}/zh`)
  expect(canonical('/')).toBe(`${SITE_URL}/zh`)
  expect(canonical('about/')).toBe(`${SITE_URL}/zh/about`)
  expect(canonical('/en/about')).toBe(`${SITE_URL}/zh/about`)
  expect(canonical('/zh')).toBe(`${SITE_URL}/zh`)
  expect(canonical('/explore?q=a#top')).toBe(`${SITE_URL}/zh/explore`)
  // only a whole segment counts as a locale prefix
  expect(canonical('/english')).toBe(`${SITE_URL}/zh/english`)
})

test('Open Graph and Twitter fields match the page and keep the site-wide ones', () => {
  const m = pageMetadata({ ...base, locale: 'en', title: 'NTU', description: 'Standards at NTU' })
  expect(m.description).toBe('Standards at NTU')
  expect(m.openGraph).toMatchObject({
    type: 'website',
    siteName: 'University Finder',
    locale: 'en_US',
    alternateLocale: ['zh_TW'],
    title: 'NTU',
    description: 'Standards at NTU',
    url: `${SITE_URL}/en/schools/1`,
    images: [{ url: `${SITE_URL}/opengraph-image.png`, width: 1200, height: 630 }],
  })
  expect(m.twitter).toMatchObject({ card: 'summary_large_image', title: 'NTU', description: 'Standards at NTU' })
})

test('pages are indexable unless index is false', () => {
  expect(pageMetadata(base).robots).toBeUndefined()
  expect(pageMetadata({ ...base, index: false }).robots).toEqual({ index: false, follow: true })
})

test('path null (the 404 page): no address is claimed', () => {
  const m = pageMetadata({ ...base, path: null })
  expect(m.alternates).toBeUndefined()
  expect(m.openGraph).not.toHaveProperty('url')
})

test('site defaults have a description and an image but no canonical that children would inherit', () => {
  const m = siteMetadata('zh')
  expect(m.title).toEqual({ default: 'University Finder', template: '%s | University Finder' })
  expect(m.description).toBeTruthy()
  expect(m.openGraph).toMatchObject({ siteName: 'University Finder', locale: 'zh_TW', type: 'website' })
  expect(m.openGraph).toHaveProperty('images')
  // Left out so that a page which only sets `title` gets its own og:title.
  expect(m.openGraph).not.toHaveProperty('title')
  expect(m.alternates).toBeUndefined()
})

test('breadcrumb data lists every level in order, each with its full address in the page language', () => {
  expect(
    breadcrumbJsonLd('en', [
      { name: 'Explore schools', path: '/explore' },
      { name: 'Stanford University', path: '/schools/10' },
      { name: 'Engineering', path: '/programs/1003' },
    ]),
  ).toEqual({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Explore schools', item: `${SITE_URL}/en/explore` },
      { '@type': 'ListItem', position: 2, name: 'Stanford University', item: `${SITE_URL}/en/schools/10` },
      { '@type': 'ListItem', position: 3, name: 'Engineering', item: `${SITE_URL}/en/programs/1003` },
    ],
  })
})

describe('school data for search engines', () => {
  const stanford = { nameZh: null, nameEn: 'Stanford University', country: 'US', city: 'Stanford', region: 'CA', webUrl: 'https://www.stanford.edu/' } as const
  const ntu = { nameZh: '國立臺灣大學', nameEn: 'National Taiwan University', country: 'TW', city: null, region: null, webUrl: null } as const

  test('names the school in the page language, its other name, where it is and its own website', () => {
    expect(schoolJsonLd(stanford, 'en')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'CollegeOrUniversity',
      name: 'Stanford University',
      url: 'https://www.stanford.edu/',
      address: { '@type': 'PostalAddress', addressCountry: 'US', addressRegion: 'CA', addressLocality: 'Stanford' },
    })
    expect(schoolJsonLd(ntu, 'en')).toMatchObject({ name: 'National Taiwan University', alternateName: '國立臺灣大學' })
    expect(schoolJsonLd(ntu, 'zh')).toMatchObject({ name: '國立臺灣大學', alternateName: 'National Taiwan University' })
  })

  test('leaves out what the data does not hold instead of guessing it', () => {
    const data = schoolJsonLd(ntu, 'zh')
    expect(data).not.toHaveProperty('url')
    expect(data.address).toEqual({ '@type': 'PostalAddress', addressCountry: 'TW' })
    expect(schoolJsonLd(stanford, 'zh')).not.toHaveProperty('alternateName')
  })
})
