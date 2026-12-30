// @vitest-environment node
const getFitDataCached = vi.fn(async (country: string) => ({ institutions: [], programs: [], country }))
vi.mock('@/lib/data', () => ({ getFitDataCached }))

const get = async (path: string) => (await import('./route')).GET(new Request(`https://example.test/api/fit-data${path}`))

beforeEach(() => getFitDataCached.mockClear())

test.each([['?region=tw', 'TW'], ['?region=us', 'US']])('%s is served and cacheable', async (qs, country) => {
  const res = await get(qs)
  expect(res.status).toBe(200)
  expect(getFitDataCached).toHaveBeenCalledWith(country)
  expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400')
})

test.each([
  '', '?', '?region=', '?region=jp', '?region=TW', '?region=tw&z=1', '?z=1&region=tw', '?region=tw&region=tw',
  '?region=tw&region=us', '?region=tw&', '?&region=tw', '?region=%74w', '?region=tw=', '?region=tw+',
])('%j is refused without reading data', async (qs) => {
  const res = await get(qs)
  expect(res.status).toBe(400)
  expect(getFitDataCached).not.toHaveBeenCalled()
})
