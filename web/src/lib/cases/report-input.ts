import { hasLocale, type Locale } from '@/i18n/config'
import { beaconPath } from '@/lib/usage/page-type'
import { MAX_FORM_VALUE } from './form-input'
import { MIN_FILL_MS } from './moderate'
import { findContacts } from './patterns'
import { REPORT_KINDS, REPORT_MAX, type FieldError, type ReportKind } from './types'

const PATH_MAX = 300

// Raw form values, all strings except the locale.
export type ReportInput = {
  locale: Locale
  path: string
  kind: string
  message: string
  website: string // honeypot
  startedAt: string // form load time, ms
}
export type CleanReport = { locale: Locale; path: string | null; kind: ReportKind; message: string }
export type ReportCheck = { ok: true; value: CleanReport } | { ok: false; errors: FieldError[] } | { ok: 'dropped' }

/**
 * The page a visitor came from, taken from an untrusted query string or form field: a path on
 * this site, without the #fragment, or null. A case's private manage link loses its token.
 */
export function cleanReportPath(raw: string): string | null {
  // Browsers drop tabs and newlines inside a URL and read "\" as "/": "/\t/evil" leaves the site.
  if (!raw.startsWith('/') || raw.length > PATH_MAX || /[\u0000-\u0020\u007f\\]/.test(raw)) return null
  const base = 'http://site.invalid'
  let pathname: string
  let url: URL
  try {
    url = new URL(raw, base)
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return null
  }
  if (url.origin !== base || /^\/[/\\]/.test(pathname) || /^\/\//.test(url.pathname)) return null
  const shown = beaconPath(pathname)
  if (shown !== pathname) return shown
  const out = url.pathname + url.search
  return out.length <= PATH_MAX ? out : null
}

export function checkReport(input: ReportInput, now: Date): ReportCheck {
  if (input.website.trim() !== '') return { ok: 'dropped' }
  const started = input.startedAt.trim() === '' ? NaN : Number(input.startedAt)
  if (!Number.isFinite(started) || now.getTime() - started < MIN_FILL_MS) {
    return { ok: false, errors: [{ field: 'form', reason: 'too_fast', code: 'tooFast' }] }
  }

  const errors: FieldError[] = []
  const kind = REPORT_KINDS.find((k) => k === input.kind)
  if (!kind) errors.push({ field: 'kind', reason: 'format', code: 'kindRequired' })
  // PostgreSQL text cannot hold NUL; other control characters are only noise.
  const message = input.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
  if (message === '') errors.push({ field: 'message', reason: 'format', code: 'messageRequired' })
  else if ([...message].length > REPORT_MAX) errors.push({ field: 'message', reason: 'format', code: 'tooLong' })
  else for (const c of findContacts(message)) errors.push({ field: 'message', reason: 'contact', code: `contact_${c}` })
  if (errors.length > 0 || !kind) return { ok: false, errors }
  return { ok: true, value: { locale: input.locale, path: cleanReportPath(input.path), kind, message } }
}

/** Builds ReportInput from untrusted form data: known names only, strings only, bounded length. */
export function readReportInput(formData: FormData): { input: ReportInput } | { errors: FieldError[] } {
  const errors: FieldError[] = []
  const str = (name: string): string => {
    const v = formData.get(name)
    if (typeof v !== 'string') return ''
    if (v.length <= MAX_FORM_VALUE) return v
    errors.push({ field: name, reason: 'format', code: 'tooLong' })
    return ''
  }
  const locale = str('locale')
  const input: ReportInput = {
    locale: hasLocale(locale) ? locale : 'zh',
    path: str('path'),
    kind: str('kind'),
    message: str('message'),
    website: str('website'),
    startedAt: str('startedAt'),
  }
  return errors.length > 0 ? { errors } : { input }
}
