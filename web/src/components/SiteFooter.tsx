import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import ReportLink from './ReportLink'

const link = 'inline-block py-1.5 underline-offset-4 hover:text-brand hover:underline'

export default function SiteFooter({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const links = [
    { href: `/${locale}/explore`, label: dict.nav.explore },
    { href: `/${locale}/compare`, label: dict.nav.compare },
    { href: `/${locale}/cases`, label: dict.nav.cases },
    { href: `/${locale}/about`, label: dict.nav.about },
    { href: `/${locale}/about#privacy`, label: dict.nav.privacy },
  ]
  return (
    <footer className="mx-auto mt-12 w-full max-w-6xl px-4 pb-10 text-sm text-subtle">
      <div className="grid gap-6 border-t border-line pt-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-2">
          <p className="font-serif text-base font-bold text-ink">{dict.site.name}</p>
          <p className="max-w-xl leading-relaxed">{dict.site.tagline}</p>
          <p className="max-w-xl text-xs leading-relaxed">{dict.about.disclaimerBody1}</p>
          <p className="text-xs">{dict.site.madeBy}</p>
        </div>
        <ul className="flex flex-wrap content-start gap-x-5 lg:-mt-1.5 lg:justify-end">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} prefetch={false} className={link}>
                {l.label}
              </Link>
            </li>
          ))}
          <li>
            <ReportLink locale={locale} label={dict.nav.report} className={link} />
          </li>
        </ul>
      </div>
    </footer>
  )
}
