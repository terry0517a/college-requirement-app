// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import type { FitData, FitProgram } from '@/lib/fit/types'

let search = 'region=tw'
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }))

const source = { name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/x', fetchedAt: '2026-10-30T03:00:00.000Z' }
const inst = (id: number, nameZh: string) => ({
  id, country: 'TW' as const, nameZh, nameEn: null, region: null, tuition: null, strengthFields: [], sat: null,
})
const prog = (id: number, nameZh: string, min: number, o: Partial<FitProgram> = {}, year = 2026): FitProgram => ({
  id, instId: 1, nameZh, nameEn: null, field: 'cs', code: null,
  tw: { sieve: { year, steps: [{ label: 'x', subjects: ['英文'], min }], source }, thresholds: null }, ...o,
})
const data: FitData = {
  institutions: [inst(1, '國立臺灣大學'), inst(2, '乙大學')],
  programs: [
    prog(1, '甲系', 12), prog(2, '乙系', 2), prog(3, '丙系', 9, { instId: 2, field: 'law' }), prog(4, '丁系', 14),
    prog(5, '希望組甲組', 5), prog(6, '戲劇學系(女)', 5), prog(7, '舊系', 5, {}, 2024),
    ...Array.from({ length: 30 }, (_, i) => prog(100 + i, `大系${i}`, 6)),
  ],
}
const profile = (grades: unknown) =>
  window.localStorage.setItem('profile:v1', JSON.stringify({ version: 1, grades, fields: [] }))
const gsat = (g: object) => ({ system: 'tw_gsat', gsat: g, listening: null })
const fields = [{ code: 'cs', name: '資訊' }, { code: 'law', name: '法律' }]

beforeEach(() => {
  vi.resetModules()
  search = 'region=tw'
  window.localStorage.clear()
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function mount() {
  const { default: ResultsView } = await import('./ResultsView')
  return render(<ResultsView locale="zh" fit={zh.fit} t={zh.results} fields={fields} />)
}
const tab = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) })
const names = (region: string) =>
  within(screen.getByRole('region', { name: region })).queryAllByRole('listitem').filter((li) => li.classList.contains('card')).map((li) => li.querySelector('a')!.textContent)

test('tier tabs show every count and one list at a time, closest to the cut-off first', async () => {
  profile(gsat({ 英文: 13 }))
  await mount()
  expect((await tab('適中')).textContent).toContain('1')
  expect((await tab('衝刺')).textContent).toContain('1')
  expect((await tab('保底')).textContent).toContain('32')
  expect(names('適中')).toEqual(['甲系'])
  fireEvent.click(await tab('保底'))
  expect(screen.queryByRole('region', { name: '適中' })).toBeNull()
  expect(names('保底')[0]).toBe('丙系')
  expect(names('保底')).toHaveLength(20)
  expect(screen.getByRole('region', { name: '保底' }).textContent).toContain('不等於錄取')
})

test('special-qualification and old-year programmes sit in their own groups until the student qualifies', async () => {
  profile(gsat({ 英文: 13 }))
  await mount()
  fireEvent.click(await tab('保底'))
  const special = screen.getByRole('region', { name: '需符合特定資格' })
  expect(special.textContent).toContain('需符合特定資格（2）')
  expect(special.textContent).toContain(zh.fit.special.required)
  expect(special.querySelector('[data-tier]')).toBeNull()
  const old = screen.getByRole('region', { name: '只有舊年度資料' })
  expect(old.textContent).toContain('只有舊年度資料（1）')
  expect(old.textContent).toContain('最近的資料是 2024 年')
  fireEvent.click(within(special).getByLabelText(/^女生/))
  expect((await tab('保底')).textContent).toContain('33')
  expect(screen.getByRole('region', { name: '需符合特定資格' }).textContent).toContain('需符合特定資格（1）')
})

test('filters by name and field, and says when nothing matches', async () => {
  profile(gsat({ 英文: 13 }))
  await mount()
  fireEvent.click(await tab('保底'))
  fireEvent.change(screen.getByLabelText('學校或校系名稱'), { target: { value: '台灣大學 乙系' } })
  await waitFor(() => expect(names('保底')).toEqual(['乙系']))
  fireEvent.change(screen.getByLabelText('學校或校系名稱'), { target: { value: '沒有這間' } })
  await waitFor(() => expect(screen.getByText(zh.results.emptyFiltered)).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: '清除篩選' }))
  await waitFor(() => expect(names('保底')).toHaveLength(20))
  fireEvent.change(screen.getByLabelText('科系領域'), { target: { value: 'law' } })
  await waitFor(() => expect(names('保底')).toEqual(['丙系']))
})

test('the open tier, the expanded count and the filters survive leaving the page', async () => {
  profile(gsat({ 英文: 13 }))
  const first = await mount()
  fireEvent.click(await tab('保底'))
  fireEvent.change(screen.getByLabelText('學校或校系名稱'), { target: { value: '臺灣' } })
  fireEvent.click(screen.getByRole('button', { name: '顯示更多' }))
  await waitFor(() => expect(names('保底')).toHaveLength(31))
  first.unmount()
  await mount()
  await waitFor(() => expect(names('保底')).toHaveLength(31))
  expect((screen.getByLabelText('學校或校系名稱') as HTMLInputElement).value).toBe('臺灣')
})

test('a profile that cannot be compared gets guidance, not zeros', async () => {
  profile(gsat({}))
  await mount()
  expect(await screen.findByText(zh.results.gaps.needGsat)).toBeTruthy()
  expect(screen.getByRole('link', { name: '修改個人檔案' }).getAttribute('href')).toBe('/zh/profile')
  expect(screen.queryByRole('button', { name: /^保底/ })).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

test('US grades on the Taiwan list: explains, and offers the US list', async () => {
  profile({ system: 'us', gpa: null, sat: { rw: 700, math: 700 }, act: null })
  await mount()
  expect(await screen.findByText(zh.results.gaps.needGsat)).toBeTruthy()
  expect(screen.getByRole('button', { name: '改看美國學校' })).toBeTruthy()
})

test('unsaved profile changes are announced', async () => {
  profile(gsat({ 英文: 13 }))
  window.localStorage.setItem('profile-draft:v1', '{"system":"tw_gsat","gsat":{"英文":"15"}}')
  await mount()
  expect(await screen.findByText(zh.results.draft, { exact: false })).toBeTruthy()
})

test('a competition is matched with the programmes that ask for it: filter, order and reason, no change of tier', async () => {
  const review = (codes: string, pct: number | null) => ({ review: { year: 2027, codes, pct, source } })
  const some: FitData = {
    institutions: [inst(1, '國立臺灣大學')],
    programs: [prog(1, '無代碼系', 12), prog(2, '要競賽系', 12), prog(3, '不要競賽系', 12), prog(4, '最重審查系', 11)],
  }
  Object.assign(some.programs[1].tw!, review('AFJN', 30))
  Object.assign(some.programs[2].tw!, review('AFN', 90))
  Object.assign(some.programs[3].tw!, review('AJ', 50))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(some))))
  const save = (projects: object[]) =>
    window.localStorage.setItem('profile:v1', JSON.stringify({ version: 1, grades: gsat({ 英文: 13 }), fields: [], projects }))

  save([])
  const before = await mount()
  expect(await screen.findByText(/就能看到哪些台灣校系指定要看/)).toBeTruthy()
  expect(screen.queryByRole('checkbox', { name: zh.results.expOnly })).toBeNull()
  const counts = (await tab('適中')).textContent
  before.unmount()

  save([{ type: 'competition', name: 'Wharton Global High School Investment Competition', summary: '', year: 2026 }])
  await mount()
  expect((await tab('適中')).textContent).toBe(counts)
  expect(screen.getByText(/競賽表現。目前清單裡有 2 個台灣校系在第二階段指定要看，其中 2 個可以/)).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: zh.results.sort }), { target: { value: 'review' } })
  expect(names('適中')).toEqual(['最重審查系', '要競賽系', '無代碼系', '不要競賽系'])
  fireEvent.click(screen.getByRole('checkbox', { name: zh.results.expOnly }))
  expect(names('適中')).toEqual(['最重審查系', '要競賽系'])
  expect(screen.getByText('第二階段指定要看競賽表現（你有填）；審查資料占甄選總成績 50%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh.results.clearFilters }))
  expect(names('適中')).toHaveLength(4)
})
