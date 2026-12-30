import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import LanguageSwitch from './LanguageSwitch'
import NavLinks from './NavLinks'
import RegionSelect from './RegionSelect'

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

// Where the links fit beside the name. Narrower than this they get a row of their own; the English
// words need more room than the Chinese ones.
const oneRow: Record<Locale, { header: string; nav: string }> = {
  zh: { header: 'md:gap-x-8', nav: 'md:order-none md:w-auto md:max-w-none md:justify-start md:gap-x-5' },
  en: { header: 'lg:gap-x-8', nav: 'lg:order-none lg:w-auto lg:max-w-none lg:justify-start lg:gap-x-5' },
}

export default function SiteHeader({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const items = [
    { href: `/${locale}/explore`, label: dict.nav.explore },
    { href: `/${locale}/compare`, label: dict.nav.compare },
    { href: `/${locale}/cases`, label: dict.nav.cases },
    { href: `/${locale}/profile`, label: dict.nav.profile },
    { href: `/${locale}/results`, label: dict.nav.results },
    { href: `/${locale}/about`, label: dict.nav.about },
  ]
  return (
    <header className="border-b border-line">
      <div className={`mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 py-1 ${oneRow[locale].header}`}>
        <Link href={`/${locale}`} className="flex min-h-11 items-center gap-2 font-serif text-lg font-semibold">
          <Seal />
          {dict.site.name}
        </Link>
        {/* Below 350px the English words do not fit on one line: two even rows of three. */}
        <nav
          aria-label={dict.nav.label}
          className={`order-3 flex w-full max-w-md flex-wrap justify-between gap-x-2.5 text-sm whitespace-nowrap ${
            locale === 'en' ? 'max-sm:text-[0.8125rem] max-[349px]:grid max-[349px]:grid-cols-3' : ''
          } ${oneRow[locale].nav}`}
        >
          <NavLinks items={items} />
        </nav>
        {/* The region menu gives way on narrow screens: it shrinks, and below 350px in English it goes
            (Explore and the home page have the same choice). */}
        <div
          className={`ml-auto flex min-w-0 flex-1 basis-32 items-center justify-end gap-3 sm:flex-none sm:basis-auto sm:gap-5 ${
            locale === 'en' ? 'max-[349px]:basis-0' : ''
          }`}
        >
          <div
            className={`min-w-0 [&_label]:min-w-0 [&_select]:min-w-0 [&_select]:text-ellipsis max-sm:[&_label>span]:sr-only ${
              locale === 'en' ? 'max-[349px]:hidden' : ''
            }`}
          >
            <RegionSelect locale={locale} labels={dict.region} />
          </div>
          <LanguageSwitch locale={locale} label={dict.lang.switchTo} />
        </div>
      </div>
    </header>
  )
}
