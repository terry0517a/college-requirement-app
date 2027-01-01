'use client'

import { Suspense, useEffect, useOptimistic, useState, startTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { Locale } from '@/i18n/config'
import { useReady } from '@/lib/use-ready'

type Region = 'all' | 'tw' | 'us'

type Labels = { label: string; all: string; tw: string; us: string }

const parse = (r: string | null | undefined): Region | null => (r === 'tw' || r === 'us' || r === 'all' ? r : null)

/** Static shell renders "all"; the Suspense child reflects the applied region after hydration. */
export default function RegionSelect({ locale, labels }: { locale: Locale; labels: Labels }) {
  return (
    <Suspense fallback={<Select labels={labels} current="all" />}>
      <WithParams locale={locale} labels={labels} />
    </Suspense>
  )
}

function WithParams({ locale, labels }: { locale: Locale; labels: Labels }) {
  const router = useRouter()
  const params = useSearchParams()
  const pathname = usePathname()
  // The results page is the only one that falls back to the last choice (kept in a cookie), so
  // it is the only one where that choice counts as applied. Read after mount so the first
  // client render matches the server HTML.
  const [saved, setSaved] = useState<Region>('all')
  useEffect(() => {
    const m = document.cookie.match(/(?:^|;\s*)region=(tw|us|all)(?:;|$)/)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cookie is only readable after mount
    setSaved(parse(m?.[1]) ?? 'all')
  }, [pathname])
  const usesSaved = pathname === `/${locale}/results`
  const current = parse(params.get('region')) ?? (usesSaved ? saved : 'all')

  function onChange(region: Region) {
    document.cookie = `region=${region}; path=/; max-age=31536000; samesite=lax`
    // On Explore the search goes on with the same keyword and filters, from page 1.
    const next = new URLSearchParams(pathname === `/${locale}/explore` ? params : undefined)
    next.set('region', region)
    next.delete('page')
    router.push(`/${locale}/explore?${next}`)
  }
  return <Select labels={labels} current={current} onChange={onChange} />
}

function Select({
  labels,
  current,
  onChange,
}: {
  labels: Labels
  current: Region
  onChange?: (region: Region) => void
}) {
  // Shows the new choice while the page is loading, then whatever the URL says.
  const [value, setValue] = useOptimistic(current)
  const ready = useReady()
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-subtle">{labels.label}</span>
      <select
        value={value}
        disabled={!ready || !onChange}
        onChange={(e) => {
          const region = e.target.value as Region
          startTransition(() => {
            setValue(region)
            onChange?.(region)
          })
        }}
        className="waits h-11 rounded-lg border border-line bg-surface py-0 pl-2.5 lg:h-8"
      >
        <option value="all">{labels.all}</option>
        <option value="tw">{labels.tw}</option>
        <option value="us">{labels.us}</option>
      </select>
    </label>
  )
}
