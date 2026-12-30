// @vitest-environment node
import { buildSitemap } from './sitemap-entries'
import { SITE_URL } from './site-url'

const entries = buildSitemap({
  schools: [{ id: 1, lastModified: '2026-12-01T00:00:00.000Z' }],
  programs: [{ id: 102, lastModified: '2026-12-16T00:00:00.000Z' }],
  caseIds: [9001],
})
const byUrl = new Map(entries.map((e) => [e.url.replace(SITE_URL, ''), e]))

test('every page is listed in both languages with its fetch date', () => {
  for (const l of ['zh', 'en']) {
    expect(byUrl.get(`/${l}/schools/1`)?.lastModified).toBe('2026-12-01T00:00:00.000Z')
    expect(byUrl.get(`/${l}/programs/102`)?.lastModified).toBe('2026-12-16T00:00:00.000Z')
    expect(byUrl.has(`/${l}/cases/9001`)).toBe(true)
    for (const p of ['', '/explore', '/cases', '/about']) expect(byUrl.has(`/${l}${p}`), l + p).toBe(true)
  }
})

test('pages listing all data carry the newest fetch date; pages without one carry none', () => {
  expect(byUrl.get('/zh/explore')?.lastModified).toBe('2026-12-16T00:00:00.000Z')
  expect(byUrl.get('/zh')?.lastModified).toBe('2026-12-16T00:00:00.000Z')
  expect(byUrl.get('/zh/cases')).not.toHaveProperty('lastModified')
})

test('tool and personal pages are left out', () => {
  for (const url of byUrl.keys()) expect(url).not.toMatch(/\/(compare|profile|results|report|cases\/(new|manage))/)
})

test('alternates name both languages and x-default', () => {
  expect(byUrl.get('/en/about')?.alternates?.languages).toEqual({
    'zh-Hant-TW': `${SITE_URL}/zh/about`,
    en: `${SITE_URL}/en/about`,
    'x-default': `${SITE_URL}/zh/about`,
  })
})

test('an empty database still gives the static pages, without dates', () => {
  const empty = buildSitemap({ schools: [], programs: [], caseIds: [] })
  expect(empty).toHaveLength(8)
  expect(empty[0]).not.toHaveProperty('lastModified')
})
