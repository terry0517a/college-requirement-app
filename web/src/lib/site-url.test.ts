// @vitest-environment node
import { resolveSiteUrl } from './site-url'

test('SITE_URL wins and loses its trailing slash', () => {
  expect(resolveSiteUrl({ SITE_URL: 'https://a.example/' })).toBe('https://a.example')
})
test('without SITE_URL the Vercel production domain is used, then localhost', () => {
  expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'b.example' })).toBe('https://b.example')
  expect(resolveSiteUrl({ SITE_URL: '', VERCEL_PROJECT_PRODUCTION_URL: 'b.example' })).toBe('https://b.example')
  expect(resolveSiteUrl({})).toBe('http://localhost:3000')
})
