import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import { breadcrumbJsonLd, type Crumb } from '@/lib/seo'

/**
 * The way back up. `trail` runs from the top to the current page: every level above this page is
 * a link, and the whole trail goes to search engines as structured data. The current page is not
 * repeated here, its name is the title right below.
 */
export default function Breadcrumbs({ locale, label, trail }: { locale: Locale; label: string; trail: Crumb[] }) {
  const above = trail.slice(0, -1)
  return (
    <>
      {/* Names come from the data sources; "<" is escaped so that no name could close the script tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd(locale, trail)).replace(/</g, '\\u003c') }}
      />
      <nav aria-label={label} className="text-sm text-subtle">
        <ol className="flex flex-wrap items-center gap-x-2">
          {above.map((c) => (
            <li key={c.path} className="flex min-w-0 items-center gap-x-2">
              <Link href={`/${locale}${c.path}`} prefetch={false} className="inline-block py-1.5 break-words hover:underline">
                {c.name}
              </Link>
              {/* After the last one too: the path leads on to the title below. */}
              <span aria-hidden="true">›</span>
            </li>
          ))}
        </ol>
      </nav>
    </>
  )
}
