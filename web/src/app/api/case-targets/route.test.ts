// @vitest-environment node
import { GET } from './route'

vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))

test('a NUL in q is stripped instead of failing', async () => {
  const res = await GET(new Request('http://localhost/api/case-targets?q=stan%00ford'))
  expect(res.status).toBe(200)
  expect(((await res.json()) as { institutionId: number }[]).map((t) => t.institutionId)).toEqual([10])
  expect(await (await GET(new Request('http://localhost/api/case-targets?q=a%00'))).json()).toEqual([])
})
