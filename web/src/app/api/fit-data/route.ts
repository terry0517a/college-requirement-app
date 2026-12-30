import { getFitDataCached } from '@/lib/data'

// Compared as text: any other spelling (extra, repeated, re-ordered or escaped parameters) would be
// a new CDN key and a fresh 2 MB database read, so only these two URLs exist.
const COUNTRY: Record<string, 'TW' | 'US'> = { '?region=tw': 'TW', '?region=us': 'US' }

export async function GET(request: Request) {
  const { search } = new URL(request.url)
  const country = Object.hasOwn(COUNTRY, search) ? COUNTRY[search] : null
  if (!country) return Response.json({ error: 'use ?region=tw or ?region=us, with nothing else' }, { status: 400 })
  const data = await getFitDataCached(country)
  return Response.json(data, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } })
}
