'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'
import { compareHref } from '@/lib/compare-params'
import { COMPARE_KEY, snapshotList, subscribeLists, writeList } from '@/lib/local-lists'

/** Fixed bottom bar with the compare count; renders nothing until localStorage says there is a selection, and on the comparison page itself. */
export default function CompareTray({
  locale,
  labels,
}: {
  locale: string
  labels: { tray: string; start: string; clear: string }
}) {
  const snap = useSyncExternalStore(subscribeLists, () => snapshotList(COMPARE_KEY), () => '')
  const onComparePage = usePathname() === `/${locale}/compare`
  if (!snap || onComparePage) return null
  const ids = snap.split(',').map(Number)
  return (
    <>
      {/* in-flow spacer so the fixed bar never covers the footer / page end */}
      <div aria-hidden="true" className="h-16" />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 text-sm">
          <span>{labels.tray.replace('{n}', String(ids.length))}</span>
          <Link
            href={compareHref(locale, ids)}
            prefetch={false}
            className="btn-primary px-3 py-1"
          >
            {labels.start}
          </Link>
          <button type="button" onClick={() => writeList(COMPARE_KEY, [])} className="ml-auto text-subtle underline">
            {labels.clear}
          </button>
        </div>
      </div>
    </>
  )
}
