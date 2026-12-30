// @vitest-environment node
import { searchFixtures } from '../../../tests/search-fixtures'
import { parseExploreParams } from '../explore-params'
import { searchInstitutions } from './explore'

const FIELDS = ['cs', 'business', 'health', 'humanities', 'engineering', 'arts']
const fixtures = searchFixtures()
beforeAll(() => fixtures.insert())
afterAll(() => fixtures.remove())

const search = (q: string, extra: Record<string, string> = {}, locale: 'zh' | 'en' = 'zh') =>
  searchInstitutions(parseExploreParams({ q, ...extra }, FIELDS), locale)
const ids = async (q: string, extra?: Record<string, string>) => (await search(q, extra)).items.map((i) => i.id)

test.each([
  ['台大', 1], ['臺大', 1], ['清大', 7001], ['成大', 7002], ['師大', 7003], ['臺師大', 7003], ['中山', 7004],
  ['中國醫', 7007], ['中央', 7008], ['NTU', 1], ['ntu', 1], ['ＮＴＵ', 1], ['NTHU', 7001],
  ['MIT', 7101], ['UCLA', 7105], ['CMU', 7106], ['BU', 7107], ['Stanford', 10], ['麻省理工', 7101],
])('%s finds its school first', async (q, id) => {
  expect((await ids(q))[0]).toBe(id)
})

test('short Latin queries never match inside a word', async () => {
  expect(await ids('NTU')).toEqual([1])
  expect(await ids('MIT')).toEqual([7101])
  expect(await ids('BU')).toEqual([7107])
  expect(await ids('CMU')).toEqual([7106, 7007])
  expect(await ids('tuck')).toEqual([])
  expect(await ids('kentuck')).toEqual([7104])
})

test('English school names match by word, whatever the punctuation or order', async () => {
  expect(await ids('university of california, los angeles')).toEqual([7105])
  expect(await ids('taiwan university')).toEqual([1, 7003])
  expect(await ids('yatsen')).toEqual([7004])
})

test.each([
  ['台大資工', 1, '資訊工程學系'], ['成大電機', 7002, '電機工程學系'], ['師大音樂', 7003, '音樂學系'],
  ['臺大 資訊', 1, '資訊工程學系'], ['臺灣大學 資訊工程', 1, '資訊工程學系'], ['臺灣大學資訊工程學系', 1, '資訊工程學系'],
  ['資工 成大', 7002, '資訊工程學系'], ['NTU computer science', 1, '資訊工程學系'], ['中央大學中文系', 7008, '中國文學系'],
])('%s finds that school with the programme on its card', async (q, id, program) => {
  const r = await search(q)
  expect(r.items.map((i) => i.id)).toEqual([id])
  expect(r.items[0].matchedPrograms.map((p) => p.nameZh)).toEqual([program])
})

test('a US school with a Chinese programme word shows the field', async () => {
  const r = await search('史丹佛資工')
  expect(r.items.map((i) => i.id)).toEqual([10])
  expect(r.items[0].matchedPrograms.map((p) => p.id)).toEqual([1002])
})

test('資工 alone finds every school with 資訊工程', async () => {
  expect((await ids('資工')).sort()).toEqual([1, 7001, 7002, 7003])
  expect((await ids('資工系')).sort()).toEqual([1, 7001, 7002, 7003])
  expect(await ids('電機系')).toEqual([7002])
})

test('醫學系: exact names first, and every match is returned', async () => {
  const r = await search('醫學系')
  expect(r.items.slice(0, 4).map((i) => i.id).sort()).toEqual([1, 7002, 7005, 7007])
  expect(r.items.slice(4).map((i) => i.id).sort()).toEqual([7004, 7006])
  const names = (id: number) => r.items.find((i) => i.id === id)!.matchedPrograms.map((p) => p.nameZh)
  expect(names(7005)).toEqual(['醫學系', '醫學系(公費生)'])
  expect(names(7007)).toEqual(['醫學系', '醫學系Ａ組', '醫學系B組', '牙醫學系', '中醫學系甲組'])
})

test('English programme words find Taiwanese schools', async () => {
  const tw = async (q: string) => (await search(q, { region: 'tw' }, 'en')).items.map((i) => i.id).sort()
  expect(await tw('computer science')).toEqual([1, 7001, 7002, 7003])
  expect(await tw('Chinese Literature')).toEqual([7001, 7008])
  // Exact names come first here too.
  const ntu = (await search('health', { region: 'tw' }, 'en')).items.find((i) => i.id === 1)!
  expect(ntu.matchedPrograms.map((p) => p.nameZh)).toEqual(['醫學系'])
  const csmu = (await search('medicine', { region: 'tw' }, 'en')).items.find((i) => i.id === 7005)!
  expect(csmu.matchedPrograms.map((p) => p.nameZh)).toEqual(['醫學系', '醫學系(公費生)', '醫學檢驗暨生物技術學系'])
  const cmu = (await search('medicine', { region: 'tw' }, 'en')).items.find((i) => i.id === 7007)!
  expect(cmu.matchedPrograms.map((p) => p.nameZh)).toEqual(['醫學系', '醫學系Ａ組', '醫學系B組', '牙醫學系', '中醫學系甲組'])
  expect(await tw('music')).toEqual([7001, 7003, 7004])
  expect(await ids('computer science', { region: 'us' })).toContain(7101)
})

test('full-width brackets and letters match half-width ones', async () => {
  expect(await ids('醫學系（公費生）')).toEqual([7005])
  expect(await ids('醫學系a組')).toEqual([7007])
})

test('a field filter narrows a school hit to its programmes in that field', async () => {
  const r = await search('成大', { field: 'cs' })
  expect(r.items.map((i) => i.id)).toEqual([7002])
  expect(r.items[0].matchedPrograms.map((p) => p.nameZh)).toEqual(['資訊工程學系'])
  // The programme itself must be in the field, not just some other programme of the school.
  expect(await ids('音樂', { field: 'cs' })).toEqual([])
})

test('a page past the end is the last real page', async () => {
  const r = await searchInstitutions(parseExploreParams({ page: '99999' }, FIELDS), 'zh')
  expect(r.page).toBe(Math.ceil(r.total / 20))
  expect(r.items.length).toBeGreaterThan(0)
  expect(await search('zzzz', { page: '9' })).toMatchObject({ total: 0, page: 1, items: [] })
})

test('a Taiwanese card names the source of its programmes, not of the domain list', async () => {
  const r = await search('成大電機')
  expect(r.items[0].sources.map((s) => s.name)).toEqual(['大學甄選入學委員會'])
  expect((await search('清大')).items[0].sources.map((s) => s.name)).toEqual(['大學甄選入學委員會'])
  expect((await search('MIT')).items[0].sources.map((s) => s.name)).toEqual(['College Scorecard (U.S. Department of Education)'])
})
