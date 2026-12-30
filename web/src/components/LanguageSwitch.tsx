'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { hasLocale, type Locale } from '@/i18n/config'

const box = 'inline-flex min-h-11 flex-none items-center text-sm whitespace-nowrap'

function Inner({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  // The hash is not part of what the router reports. Read it when the visitor reaches for the
  // link, which is always before the click, so opening in a new tab keeps it too.
  const [hash, setHash] = useState('')
  const readHash = () => setHash(window.location.hash)
  const other: Locale = locale === 'zh' ? 'en' : 'zh'
  const segments = pathname.split('/')
  if (hasLocale(segments[1])) segments[1] = other
  else segments.splice(1, 0, other)
  const href = segments.join('/') + (search ? `?${search}` : '') + hash
  return (
    <Link
      href={href}
      prefetch={false}
      hrefLang={other}
      onPointerEnter={readHash}
      onPointerDown={readHash}
      onFocus={readHash}
      className={`${box} text-brand hover:underline`}
    >
      {label}
    </Link>
  )
}

export default function LanguageSwitch(props: { locale: Locale; label: string }) {
  return (
    <Suspense fallback={<span className={`${box} text-subtle`}>{props.label}</span>}>
      <Inner {...props} />
    </Suspense>
  )
}
