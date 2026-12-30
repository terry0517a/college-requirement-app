import type { MetadataRoute } from 'next'
import { locales } from '@/i18n/config'
import { languageAlternates } from './seo'
import { SITE_URL } from './site-url'

/** A page's id and the newest fetch date (ISO) of the data on it. */
export type SitemapRow = { id: number; lastModified: string }

/**
 * The public pages worth finding in a search. Left out on purpose: /compare (endless combinations),
 * /profile, /results, /cases/new, /report and case manage links.
 */
export function buildSitemap(data: {
  schools: SitemapRow[]
  programs: SitemapRow[]
  caseIds: number[]
}): MetadataRoute.Sitemap {
  const rows = [...data.schools, ...data.programs]
  const newest = rows.reduce<string | undefined>(
    (max, r) => (max === undefined || r.lastModified > max ? r.lastModified : max),
    undefined,
  )
  const pages: { path: string; lastModified?: string }[] = [
    { path: '', lastModified: newest },
    { path: '/explore', lastModified: newest },
    { path: '/cases' },
    { path: '/about' },
    ...data.schools.map((r) => ({ path: `/schools/${r.id}`, lastModified: r.lastModified })),
    ...data.programs.map((r) => ({ path: `/programs/${r.id}`, lastModified: r.lastModified })),
    ...data.caseIds.map((id) => ({ path: `/cases/${id}` })),
  ]
  return pages.flatMap(({ path, lastModified }) =>
    locales.map((locale) => ({
      url: `${SITE_URL}/${locale}${path}`,
      ...(lastModified && { lastModified }),
      alternates: { languages: languageAlternates(path) },
    })),
  )
}
