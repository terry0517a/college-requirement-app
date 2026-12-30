import type { Locale } from '@/i18n/config'

/**
 * Address of the report form, telling it which page the visitor came from. Left out for a case's
 * private manage page, whose path contains the secret that can delete the case, and for the form itself.
 */
export function reportHref(locale: Locale, pathname: string | null): string {
  const form = `/${locale}/report`
  if (!pathname || pathname.startsWith(form) || /\/cases\/manage(\/|$)/i.test(pathname)) return form
  return `${form}?path=${encodeURIComponent(pathname)}`
}
