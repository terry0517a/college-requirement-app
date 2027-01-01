// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import ProfileForm from './ProfileForm'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const fields = [
  { code: 'cs', name: '資訊' },
  { code: 'bio', name: '生命科學' },
]
const ui = () => <ProfileForm locale="zh" fields={fields} t={zh.profile} subjects={zh.fit.subjects} reviewItems={zh.fit.reviewNames} />

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  push.mockReset()
})

test('saving stores gsat grades and fields, then navigates to results', async () => {
  render(ui())
  fireEvent.change(screen.getByLabelText('英文'), { target: { value: '15' } })
  fireEvent.change(screen.getByLabelText('數學A'), { target: { value: '15' } })
  fireEvent.click(screen.getByLabelText('資訊'))
  fireEvent.click(screen.getByRole('button', { name: '儲存並看結果' }))
  const stored = JSON.parse(window.localStorage.getItem('profile:v1')!)
  expect(stored.grades.gsat).toEqual({ 英文: 15, 數學A: 15 })
  expect(stored.fields).toEqual(['cs'])
  expect(push).toHaveBeenCalledWith('/zh/results')
})

test('shows a previously stored profile', async () => {
  window.localStorage.setItem(
    'profile:v1',
    JSON.stringify({
      version: 1,
      grades: { system: 'tw_gsat', gsat: { 國文: 12 }, listening: 'A' },
      fields: ['bio'],
      budget: null,
      residence: { country: 'TW', usState: null },
      projects: [],
      experiences: [],
      updatedAt: '2026-11-01T00:00:00.000Z',
    }),
  )
  render(ui())
  await waitFor(() => expect((screen.getByLabelText('國文') as HTMLSelectElement).value).toBe('12'))
  expect((screen.getByLabelText('生命科學') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('資訊') as HTMLInputElement).checked).toBe(false)
})

test('clear removes the stored profile after confirm', async () => {
  window.localStorage.setItem('profile:v1', JSON.stringify({ version: 1, fields: ['cs'] }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(ui())
  fireEvent.click(screen.getByRole('button', { name: '清除檔案' }))
  expect(window.localStorage.getItem('profile:v1')).toBeNull()
})

test('does not overwrite storage or navigate when the profile cannot be parsed', async () => {
  const schema = await import('@/lib/profile/schema')
  window.localStorage.setItem('profile:v1', 'KEEP')
  const spy = vi.spyOn(schema, 'parseProfile')
  render(ui())
  fireEvent.change(screen.getByLabelText('英文'), { target: { value: '15' } })
  spy.mockReturnValueOnce(null)
  fireEvent.click(screen.getByRole('button', { name: '儲存並看結果' }))
  expect(window.localStorage.getItem('profile:v1')).toBe('KEEP')
  expect(push).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe(zh.profile.saveError)
  spy.mockRestore()
})

const save = () => fireEvent.click(screen.getByRole('button', { name: '儲存並看結果' }))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const saved = () => JSON.parse(window.localStorage.getItem('profile:v1') ?? 'null')

test('saving without any grade is stopped with a message at the field', () => {
  render(ui())
  save()
  expect(saved()).toBeNull()
  expect(push).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe('請至少填一科學測級分')
  expect(document.activeElement).toBe(screen.getByLabelText('國文'))
  type('英文', '13')
  expect(screen.queryByRole('alert')).toBeNull()
  save()
  expect(push).toHaveBeenCalledWith('/zh/results')
})

test('US: one SAT section without the other is refused', () => {
  render(ui())
  fireEvent.change(screen.getByLabelText(/^成績制度/), { target: { value: 'us' } })
  save()
  expect(screen.getByRole('alert').textContent).toBe(zh.profile.errors.needSatOrAct)
  type('SAT 閱讀與寫作', '700')
  save()
  expect(screen.getByRole('alert').textContent).toBe('SAT 兩科要一起填，才算得出總分')
  expect(saved()).toBeNull()
  type('SAT 數學', '750')
  save()
  expect(saved().grades.sat).toEqual({ rw: 700, math: 750 })
})

test('a ROC project year is announced and stored as a western year', () => {
  render(ui())
  type('英文', '13')
  fireEvent.click(screen.getByRole('button', { name: '新增實戰項目' }))
  type('第 1 項 年份（西元）', '114')
  expect(screen.getByText('民國 114 年，會存成西元 2025 年')).toBeTruthy()
  save()
  expect(saved().projects[0].year).toBe(2025)
})

test('an impossible project year is refused, not dropped', () => {
  render(ui())
  type('英文', '13')
  fireEvent.click(screen.getByRole('button', { name: '新增實戰項目' }))
  type('第 1 項 年份（西元）', '19')
  save()
  expect(screen.getByRole('alert').textContent).toBe(zh.profile.errors.year)
  expect(saved()).toBeNull()
})

test('unsaved changes come back with a notice, and can be discarded', () => {
  window.localStorage.setItem('profile:v1', JSON.stringify({ version: 1, grades: { system: 'tw_gsat', gsat: { 英文: 12 }, listening: null } }))
  const first = render(ui())
  expect(screen.queryByText(zh.profile.draftNotice)).toBeNull()
  type('英文', '15')
  first.unmount()
  expect(saved().grades.gsat).toEqual({ 英文: 12 })
  render(ui())
  expect((screen.getByLabelText('英文') as HTMLSelectElement).value).toBe('15')
  expect(screen.getByText(zh.profile.draftNotice)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
  expect((screen.getByLabelText('英文') as HTMLSelectElement).value).toBe('12')
  expect(screen.queryByText(zh.profile.draftNotice)).toBeNull()
  expect(window.localStorage).toHaveLength(1)
})

test('saving removes the draft', () => {
  render(ui())
  type('英文', '15')
  expect(window.localStorage).toHaveLength(1)
  save()
  expect(Object.keys(window.localStorage)).toEqual(['profile:v1'])
})

test('says so when the browser refuses to store the profile', () => {
  render(ui())
  type('英文', '15')
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  save()
  spy.mockRestore()
  expect(screen.getByRole('alert').textContent).toBe(zh.profile.storageError)
  expect(push).not.toHaveBeenCalled()
})

test('English labels name the subjects in English with the Chinese in brackets', () => {
  render(<ProfileForm locale="en" fields={fields} t={en.profile} subjects={en.fit.subjects} reviewItems={en.fit.reviewNames} />)
  expect(screen.getByLabelText('Math A (數學A)')).toBeTruthy()
  expect(screen.getByLabelText('Science (自然)')).toBeTruthy()
})

test('every section says what it is used for', () => {
  render(ui())
  const t = zh.profile
  for (const hint of [t.gradesHintTw, t.fieldsHint, t.budgetHint, t.residenceHint]) expect(screen.getByText(hint, { exact: false })).toBeTruthy()
  for (const hint of [t.projectsHint, t.experiencesHint]) expect(screen.getByText(hint)).toBeTruthy()
  fireEvent.change(screen.getByLabelText(/^成績制度/), { target: { value: 'us' } })
  expect(screen.getByText(t.gradesHintUs, { exact: false })).toBeTruthy()
})

test('each entry says which official review item it belongs to', async () => {
  render(<ProfileForm locale="zh" fields={[]} t={zh.profile} subjects={zh.fit.subjects} reviewItems={zh.fit.reviewNames} />)
  fireEvent.click(await screen.findByRole('button', { name: zh.profile.addProject }))
  expect(screen.getByText('對應官方審查項目：競賽表現')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh.profile.addExperience }))
  expect(screen.getByText('對應官方審查項目：社團活動經驗')).toBeTruthy()
  fireEvent.change(screen.getAllByRole('combobox', { name: /類型/ }).at(-1)!, { target: { value: 'internship' } })
  expect(screen.getByText(zh.profile.officialItemNone)).toBeTruthy()
})
