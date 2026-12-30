'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Locale } from '@/i18n/config'
import { reportHref } from '@/lib/report-link'

type Props = { locale: Locale; label: string; className?: string }

function WithPath({ locale, label, className }: Props) {
  return (
    <Link href={reportHref(locale, usePathname())} prefetch={false} className={className}>
      {label}
    </Link>
  )
}

export default function ReportLink(props: Props) {
  return (
    <Suspense
      fallback={
        <Link href={reportHref(props.locale, null)} prefetch={false} className={props.className}>
          {props.label}
        </Link>
      }
    >
      <WithPath {...props} />
    </Suspense>
  )
}
