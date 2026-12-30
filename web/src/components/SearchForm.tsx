import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'

/** One search box that opens Explore with the results. A plain GET form, so it works without JavaScript. */
export default function SearchForm({ locale, dict, className = '' }: { locale: Locale; dict: Dictionary; className?: string }) {
  return (
    <form action={`/${locale}/explore`} method="get" className={`flex max-w-lg gap-2 ${className}`}>
      <input
        type="search"
        name="q"
        placeholder={dict.home.searchPlaceholder}
        aria-label={dict.home.searchPlaceholder}
        className="min-w-0 flex-1 rounded-lg border border-line px-3.5 py-2 placeholder:text-subtle"
      />
      <button type="submit" className="btn-primary">
        {dict.home.searchButton}
      </button>
    </form>
  )
}
