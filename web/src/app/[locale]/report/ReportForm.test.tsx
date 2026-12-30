// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import type { ReportFormState } from './actions'
import ReportForm from './ReportForm'

const submit = vi.fn<(prev: ReportFormState, fd: FormData) => Promise<ReportFormState>>()
vi.mock('./actions', () => ({ submitReportAction: (p: ReportFormState, fd: FormData) => submit(p, fd) }))
beforeEach(() => submit.mockReset())
afterEach(cleanup)

const ui = (path: string | null = '/zh/programs/101') => (
  <ReportForm locale="zh" path={path} t={zh.report} errors={{ ...zh.caseForm.errors, ...zh.report.errors }} count={zh.caseForm.count} />
)

test('shows the page it is about, sends it, and thanks the visitor', async () => {
  submit.mockResolvedValue({ status: 'done' })
  const { container } = render(ui())
  expect(screen.getByText('/zh/programs/101')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('問題類型'), { target: { value: 'number' } })
  fireEvent.change(screen.getByLabelText('說明'), { target: { value: '級分不對' } })
  expect(container.querySelector('form')!.getAttribute('method')).toBe('post')
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  expect(await screen.findByText(zh.report.done.thanks)).toBeTruthy()
  expect(screen.getByRole('link', { name: zh.report.done.back }).getAttribute('href')).toBe('/zh/programs/101')
  const fd = submit.mock.calls[0][1]
  expect(Object.fromEntries(['locale', 'path', 'kind', 'message', 'website'].map((k) => [k, fd.get(k)]))).toEqual({
    locale: 'zh', path: '/zh/programs/101', kind: 'number', message: '級分不對', website: '',
  })
  expect(Number(fd.get('startedAt'))).toBeGreaterThan(0)
})

test('a refused message keeps the text and shows why', async () => {
  submit.mockResolvedValue({ status: 'error', errors: [{ field: 'message', reason: 'contact', code: 'contact_phone' }] })
  render(ui(null))
  fireEvent.change(screen.getByLabelText('說明'), { target: { value: '請打 0912345678' } })
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  expect((await screen.findByRole('alert')).textContent).toContain(zh.caseForm.errors.contact_phone)
  const box = screen.getByLabelText('說明') as HTMLTextAreaElement
  expect(box.value).toBe('請打 0912345678')
  expect(box.getAttribute('aria-invalid')).toBe('true')
  expect(screen.queryByText(zh.report.page)).toBeNull()
})

test('asking for a takedown asks for the case number', () => {
  render(ui())
  expect(screen.getByText(zh.report.messageHint)).toBeTruthy()
  fireEvent.change(screen.getByLabelText('問題類型'), { target: { value: 'takedown' } })
  expect(screen.getByText(zh.report.messageHintTakedown)).toBeTruthy()
})
