'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

type Item = { href: string; label: string }

const base = 'inline-flex min-h-11 items-center decoration-brand decoration-2 underline-offset-8 hover:underline'

/** usePathname needs a Suspense boundary on pages whose address is unknown at build time. */
function PathReporter({ onChange }: { onChange: (pathname: string) => void }) {
  const pathname = usePathname()
  useEffect(() => onChange(pathname), [pathname, onChange])
  return null
}

/**
 * The header links. They stay outside the boundary, so they are usable at once and never replaced;
 * only the mark on the current one arrives after loading.
 */
export default function NavLinks({ items }: { items: Item[] }) {
  const [pathname, setPathname] = useState<string | null>(null)
  return (
    <>
      <Suspense fallback={null}>
        <PathReporter onChange={setPathname} />
      </Suspense>
      {items.map(({ href, label }) => {
        // 'page' on the page itself, 'true' on a page below it (one case under Cases).
        const current = pathname === href ? 'page' : pathname?.startsWith(`${href}/`) ? 'true' : undefined
        return (
          <Link key={href} href={href} prefetch={false} aria-current={current} className={current ? `${base} underline` : base}>
            {label}
          </Link>
        )
      })}
    </>
  )
}
