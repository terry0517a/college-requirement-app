import type { MetadataRoute } from 'next'
import { listCaseIdsForSitemapCached } from '@/lib/data'
import { listSitemapProgramsCached, listSitemapSchoolsCached } from '@/lib/site-data'
import { buildSitemap } from '@/lib/sitemap-entries'

// Stays under the 50,000-URL limit of one sitemap file:
// 2 locales x (4 static + 5000 schools + 14,996 programs + 5000 cases) = 50,000 at most.
const MAX_SCHOOLS = 5000
const MAX_PROGRAMS = 14996
const MAX_CASES = 5000

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [schools, programs, caseIds] = await Promise.all([
    listSitemapSchoolsCached(MAX_SCHOOLS),
    listSitemapProgramsCached(MAX_PROGRAMS),
    listCaseIdsForSitemapCached(MAX_CASES),
  ])
  return buildSitemap({ schools, programs, caseIds })
}
