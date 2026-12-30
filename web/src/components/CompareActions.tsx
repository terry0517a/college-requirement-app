'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { compareHref } from '@/lib/compare-params'
import { COMPARE_KEY, readList, snapshotList, writeList } from '@/lib/local-lists'

// The table follows ?ids=, the "add to compare" buttons follow the stored list. While the two are the
// same set, removing here changes both, and Back must change both back. `own` holds the sets that were
// the visitor's own list (not somebody's shared link); `left` is the list as this page last left it.
const own = new Set<string>()
let left: string | null = null

function dropFromList(shown: number[], drop: number[]) {
  const before = snapshotList(COMPARE_KEY)
  const next = readList(COMPARE_KEY).filter((id) => !drop.includes(id))
  if (before === shown.join(',')) own.add(before).add(next.join(','))
  writeList(COMPARE_KEY, next)
  left = next.join(',')
}

/** After Back / Forward between sets of the own list, stores the set now shown. Renders nothing. */
export function CompareListSync({ ids }: { ids: number[] }) {
  const key = ids.join(',')
  useEffect(() => {
    if (!own.has(key) || left === key || snapshotList(COMPARE_KEY) !== left) return
    left = key
    writeList(COMPARE_KEY, key ? key.split(',').map(Number) : [])
  }, [key])
  return null
}

const link = 'inline-block py-1.5 font-normal text-subtle underline hover:text-brand'

/** Takes one program out of the comparison: a link, so Back returns to the previous set. */
export function CompareRemove({
  locale,
  ids,
  id,
  name,
  labels,
}: {
  locale: string
  ids: number[]
  id: number
  name: string
  labels: { removeOne: string; removeNamed: string }
}) {
  return (
    <Link
      href={compareHref(locale, ids.filter((x) => x !== id))}
      prefetch={false}
      scroll={false}
      onNavigate={() => dropFromList(ids, [id])}
      aria-label={labels.removeNamed.replace('{name}', () => name)}
      className={`${link} text-xs`}
    >
      {labels.removeOne}
    </Link>
  )
}

export function CompareClear({ locale, ids, label }: { locale: string; ids: number[]; label: string }) {
  return (
    <Link href={compareHref(locale, [])} prefetch={false} scroll={false} onNavigate={() => dropFromList(ids, ids)} className={`${link} text-sm`}>
      {label}
    </Link>
  )
}
