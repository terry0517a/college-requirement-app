import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import LanguageSwitch from './LanguageSwitch'
import RegionSelect from './RegionSelect'

const navLink = 'py-1 underline-offset-8 decoration-2 decoration-brand hover:underline'

/** A square seal, the way a publisher stamps a title page. */
export function Seal({ className = 'h-6 w-6 text-sm' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex flex-none items-center justify-center rounded-md bg-brand font-serif leading-none font-bold text-page ${className}`}
    >
      學
    </span>
  )
}

export default function SiteHeader({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3">
        <Link href={`/${locale}`} className="flex items-center gap-2 font-serif text-lg font-semibold">
          <Seal />
          {dict.site.name}
        </Link>
        <nav className="order-3 flex w-full gap-x-5 overflow-x-auto text-sm whitespace-nowrap [scrollbar-width:none] sm:order-none sm:w-auto">
          <Link href={`/${locale}/explore`} prefetch={false} className={navLink}>{dict.nav.explore}</Link>
          <Link href={`/${locale}/compare`} prefetch={false} className={navLink}>{dict.nav.compare}</Link>
          <Link href={`/${locale}/cases`} prefetch={false} className={navLink}>{dict.nav.cases}</Link>
          <Link href={`/${locale}/profile`} prefetch={false} className={navLink}>{dict.nav.profile}</Link>
          <Link href={`/${locale}/results`} prefetch={false} className={navLink}>{dict.nav.results}</Link>
          <Link href={`/${locale}/about`} prefetch={false} className={navLink}>{dict.nav.about}</Link>
        </nav>
        <div className="ml-auto flex h-8 items-center gap-5">
          <RegionSelect locale={locale} labels={dict.region} />
          <LanguageSwitch locale={locale} label={dict.lang.switchTo} />
        </div>
      </div>
    </header>
  )
}
