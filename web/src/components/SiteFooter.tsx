import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'

export default function SiteFooter({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const links = [
    { href: `/${locale}/explore`, label: dict.nav.explore },
    { href: `/${locale}/compare`, label: dict.nav.compare },
    { href: `/${locale}/cases`, label: dict.nav.cases },
    { href: `/${locale}/about`, label: dict.nav.about },
  ]
  return (
    <footer className="mx-auto mt-12 w-full max-w-6xl px-4 pb-10 text-sm text-subtle">
      <div className="grid gap-6 border-t border-line pt-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-2">
          <p className="font-serif text-base font-bold text-ink">{dict.site.name}</p>
          <p className="max-w-xl leading-relaxed">{dict.site.tagline}</p>
          <p className="max-w-xl text-xs leading-relaxed">{dict.about.disclaimerBody1}</p>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 sm:justify-end">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} prefetch={false} className="underline-offset-4 hover:text-brand hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  )
}
