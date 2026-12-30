import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { getCoverage, latestFetchBySource, listSitemapPrograms, listSitemapSchools } from './queries/meta'

// Cached reads for the pages that describe the site itself (About, sitemap). Same rules as data.ts.

export async function getCoverageCached() {
  'use cache'
  cacheLife('days')
  cacheTag('sources', 'institutions')
  return getCoverage()
}

export async function latestFetchBySourceCached() {
  'use cache'
  cacheLife('days')
  cacheTag('sources', 'institutions')
  return latestFetchBySource()
}

export async function listSitemapSchoolsCached(limit: number) {
  'use cache'
  cacheLife('days')
  cacheTag('institutions')
  return listSitemapSchools(limit)
}

export async function listSitemapProgramsCached(limit: number) {
  'use cache'
  cacheLife('days')
  cacheTag('institutions')
  return listSitemapPrograms(limit)
}
