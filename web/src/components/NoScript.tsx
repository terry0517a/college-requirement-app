import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'

/** Shown only without JavaScript: says so and links to pages that are complete without it. */
export default function NoScript({ locale, t }: { locale: Locale; t: Dictionary['profile'] }) {
  return (
    <noscript>
      <p className="rounded-lg bg-tint px-4 py-3 text-sm">
        {t.noscript}
        {locale === 'en' && ' '}
        <a href={`/${locale}`} className="underline">{t.noscriptHome}</a>
        {' · '}
        <a href={`/${locale}/about`} className="underline">{t.noscriptAbout}</a>
      </p>
    </noscript>
  )
}
