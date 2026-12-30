import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import type { Locale } from '@/i18n/config'
import type { ExploreParams } from './explore-params'
import { searchInstitutions } from './queries/explore'
import { listFields, listSources } from './queries/meta'
import { getCompareItems } from './queries/compare'
import { countCasesForPrograms, getCase, listCaseIdsForSitemap, listCases, recentCases } from './queries/cases'
import type { CaseResult } from './cases/types'
import { getFitData } from './queries/fit-data'
import { getProgram, listProgramIdsForPrerender as listProgramIds } from './queries/program'
import { getSchool, listSchoolIdsForPrerender as listIds } from './queries/school'

// Every export: async, 'use cache', cacheLife + cacheTag, delegates to queries/*.
// Return values must be serializable (no bigint).

export async function getFields() {
  'use cache'
  cacheLife('days')
  cacheTag('fields')
  return listFields()
}

export async function getSources() {
  'use cache'
  cacheLife('days')
  cacheTag('sources')
  return listSources()
}

// Primitive args only (the caller passes the already-normalised params), so the
// cache key space stays bounded; ExploreParams is rebuilt inside.
export async function searchInstitutionsCached(
  q: string | null,
  region: ExploreParams['region'],
  field: string | null,
  control: ExploreParams['control'],
  maxTuition: number | null,
  size: ExploreParams['size'],
  page: number,
  locale: Locale,
) {
  'use cache'
  cacheLife('hours')
  cacheTag('institutions')
  return searchInstitutions({ q, region, field, control, maxTuition, size, page }, locale)
}

// School and program data changes at most weekly and nothing revalidates these tags after an
// import, so time alone refreshes them: 'days' = checked again after a day, kept for up to a week.
// An id that does not exist yet is only remembered for hours.
export async function getSchoolCached(id: number) {
  'use cache'
  cacheTag('institutions', `school-${id}`)
  const school = await getSchool(id)
  if (school) cacheLife('days')
  else cacheLife('hours')
  return school
}

export async function listSchoolIdsForPrerender(limit: number, fallback = true) {
  'use cache'
  cacheLife('days')
  cacheTag('institutions')
  return listIds(limit, fallback)
}

export async function getProgramCached(id: number) {
  'use cache'
  cacheTag('institutions', `program-${id}`)
  const program = await getProgram(id)
  if (program) cacheLife('days')
  else cacheLife('hours')
  return program
}

export async function listProgramIdsForPrerender(limit: number, fallback = true) {
  'use cache'
  cacheLife('days')
  cacheTag('institutions')
  return listProgramIds(limit, fallback)
}

// ids arrive as a comma-joined string (primitive cache key); rebuilt into numbers inside.
export async function getCompareItemsCached(idsCsv: string) {
  'use cache'
  cacheLife('hours')
  cacheTag('institutions', 'cases')
  const ids = idsCsv ? idsCsv.split(',').map(Number) : []
  return getCompareItems(ids)
}

export async function getFitDataCached(country: 'TW' | 'US') {
  'use cache'
  cacheLife('days')
  cacheTag('fit-data')
  return getFitData(country)
}

// Case submissions; every write invalidates the 'cases' tag.
export async function listCasesCached(
  country: 'TW' | 'US' | null,
  institutionId: number | null,
  programId: number | null,
  year: number | null,
  result: CaseResult | null,
  page: number,
) {
  'use cache'
  cacheLife('hours')
  cacheTag('cases')
  return listCases({ country, institutionId, programId, year, result, page })
}

export async function getCaseCached(id: number) {
  'use cache'
  cacheLife('hours')
  cacheTag('cases')
  return getCase(id)
}

export async function countCasesForProgramsCached(ids: number[]) {
  'use cache'
  cacheLife('hours')
  cacheTag('cases')
  return countCasesForPrograms([...new Set(ids)].sort((a, b) => a - b))
}

// 'days' as well: this block is part of every school and program page, and the shortest-lived
// entry sets the lifetime of the whole page.
export async function recentCasesCached(institutionId: number, programId: number | null) {
  'use cache'
  cacheLife('days')
  cacheTag('cases')
  return recentCases(institutionId, programId)
}

export async function listCaseIdsForSitemapCached(limit: number) {
  'use cache'
  cacheLife('hours')
  cacheTag('cases')
  return listCaseIdsForSitemap(limit)
}
