'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { useProfile } from '@/lib/fit/use-fit'
import FitBadge from './FitBadge'

const noopSubscribe = () => () => {}

/** Fit cell of the comparison: the badge, a dash while there is none, or a prompt when no profile is stored. */
export default function CompareFit({
  programId,
  country,
  labels,
  prompt,
  locale,
}: {
  programId: number
  country: 'TW' | 'US'
  labels: Dictionary['fit']
  prompt: string
  locale: Locale
}) {
  const profile = useProfile()
  // The server cannot know about the profile: show the prompt only once the browser has looked.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false)
  if (mounted && !profile) {
    return (
      <Link href={`/${locale}/profile`} prefetch={false} className="text-subtle underline hover:text-brand">
        {prompt}
      </Link>
    )
  }
  return (
    <div className="text-subtle empty:before:content-['—']">
      <FitBadge programId={programId} country={country} labels={labels} locale={locale} />
    </div>
  )
}
